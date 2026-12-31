import Foundation
import AppKit
import WebKit
import PDFKit

// Usage: swift scripts/render-pdf.swift <input.html> <output.pdf> [landscape|portrait] [single|paged] [lowink]
let args = CommandLine.arguments
guard args.count >= 3 else {
    fputs("Usage: swift render-pdf.swift <input.html> <output.pdf> [landscape|portrait] [single|paged] [lowink]\n", stderr)
    exit(1)
}

let inputPath = URL(fileURLWithPath: args[1]).standardizedFileURL
let outputPath = URL(fileURLWithPath: args[2]).standardizedFileURL
let orientation = args.count >= 4 ? args[3].lowercased() : "portrait"
let mode = args.count >= 5 ? args[4].lowercased() : (orientation == "landscape" ? "single" : "paged")
let lowInk = args.count >= 6 && args[5].lowercased() == "lowink"

let pageWidthPt: CGFloat = orientation == "landscape" ? 792.0 : 612.0
let pageHeightPt: CGFloat = orientation == "landscape" ? 612.0 : 792.0

class PDFRenderer: NSObject, WKNavigationDelegate {
    let webView: WKWebView
    let outputURL: URL
    let pageW: CGFloat
    let pageH: CGFloat
    let mode: String

    init(outputURL: URL, pageW: CGFloat, pageH: CGFloat, mode: String) {
        self.outputURL = outputURL
        self.pageW = pageW
        self.pageH = pageH
        self.mode = mode

        let config = WKWebViewConfiguration()
        if lowInk {
            let script = WKUserScript(source: "window.__LOW_INK__ = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(script)
        }
        // At 96 CSS px/in vs 72 pt/in, 11in = 1056px, 8.5in = 816px
        let cssW = pageW * (96.0 / 72.0)
        let cssH = pageH * (96.0 / 72.0)
        self.webView = WKWebView(frame: CGRect(x: 0, y: 0, width: cssW, height: cssH), configuration: config)
        super.init()
        self.webView.navigationDelegate = self
    }

    func load(url: URL) {
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Give fonts and SVG layout a brief moment to settle
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            if self.mode == "single" {
                self.renderSinglePage()
            } else {
                self.renderMultiPage()
            }
        }
    }

    func renderSinglePage() {
        // Create PDF using WKPDFConfiguration at exact CSS page size, then scale cleanly to 792x612 pt (US Letter)
        let cssW = pageW * (96.0 / 72.0)
        let cssH = pageH * (96.0 / 72.0)
        let pdfConfig = WKPDFConfiguration()
        pdfConfig.rect = CGRect(x: 0, y: 0, width: cssW, height: cssH)

        webView.createPDF(configuration: pdfConfig) { result in
            switch result {
            case .success(let data):
                // Rescale from 96dpi points (1056x816) to exact 72dpi US Letter points (792x612) using CoreGraphics PDF context
                guard let provider = CGDataProvider(data: data as CFData),
                      let srcDoc = CGPDFDocument(provider),
                      let srcPage = srcDoc.page(at: 1) else {
                    fputs("Failed to parse generated single-page PDF\n", stderr)
                    exit(1)
                }
                var mediaBox = CGRect(x: 0, y: 0, width: self.pageW, height: self.pageH)
                guard let consumer = CGDataConsumer(url: self.outputURL as CFURL),
                      let ctx = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
                    fputs("Failed to create output PDF context\n", stderr)
                    exit(1)
                }
                ctx.beginPDFPage(nil)
                let srcBox = srcPage.getBoxRect(.mediaBox)
                let scaleX = self.pageW / srcBox.width
                let scaleY = self.pageH / srcBox.height
                ctx.scaleBy(x: scaleX, y: scaleY)
                ctx.drawPDFPage(srcPage)
                ctx.endPDFPage()
                ctx.closePDF()
                print("Rendered 1-page PDF (\(Int(self.pageW))x\(Int(self.pageH)) pt) -> \(self.outputURL.path)")
                exit(0)
            case .failure(let err):
                fputs("PDF creation error: \(err.localizedDescription)\n", stderr)
                exit(1)
            }
        }
    }

    func renderMultiPage() {
        // Measure how many explicit .print-page elements exist; render each cleanly at exact US Letter size!
        webView.evaluateJavaScript("document.querySelectorAll('.print-page').length") { val, _ in
            let count = (val as? Int) ?? 0
            if count > 0 {
                self.renderExplicitPages(count: count)
            } else {
                self.renderWithPrintOperation()
            }
        }
    }

    func renderExplicitPages(count: Int) {
        let cssW = pageW * (96.0 / 72.0)
        let cssH = pageH * (96.0 / 72.0)
        var mediaBox = CGRect(x: 0, y: 0, width: pageW, height: pageH)
        guard let consumer = CGDataConsumer(url: outputURL as CFURL),
              let ctx = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
            fputs("Failed to open output PDF context\n", stderr)
            exit(1)
        }

        // Expand webview height to cover all pages
        webView.frame = CGRect(x: 0, y: 0, width: cssW, height: cssH * CGFloat(count))
        let pdfConfig = WKPDFConfiguration()
        pdfConfig.rect = CGRect(x: 0, y: 0, width: cssW, height: cssH * CGFloat(count))

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
            self.webView.createPDF(configuration: pdfConfig) { result in
                switch result {
                case .success(let data):
                    guard let provider = CGDataProvider(data: data as CFData),
                          let srcDoc = CGPDFDocument(provider),
                          let srcPage = srcDoc.page(at: 1) else {
                        fputs("Failed to read tall PDF\n", stderr)
                        exit(1)
                    }
                    let srcBox = srcPage.getBoxRect(.mediaBox)
                    let scale = self.pageW / srcBox.width
                    for i in 0..<count {
                        ctx.beginPDFPage(nil)
                        ctx.saveGState()
                        ctx.scaleBy(x: scale, y: scale)
                        // PDF origin is bottom-left; page 0 is at the top of srcBox
                        let yOffset = -(CGFloat(count - 1 - i) * cssH)
                        ctx.translateBy(x: 0, y: yOffset)
                        ctx.drawPDFPage(srcPage)
                        ctx.restoreGState()
                        ctx.endPDFPage()
                    }
                    ctx.closePDF()
                    print("Rendered \(count)-page PDF (\(Int(self.pageW))x\(Int(self.pageH)) pt) -> \(self.outputURL.path)")
                    exit(0)
                case .failure(let err):
                    fputs("Multi-page PDF creation error: \(err.localizedDescription)\n", stderr)
                    exit(1)
                }
            }
        }
    }

    func renderWithPrintOperation() {
        let printInfo = NSPrintInfo()
        printInfo.paperSize = NSSize(width: pageW, height: pageH)
        printInfo.topMargin = 0
        printInfo.bottomMargin = 0
        printInfo.leftMargin = 0
        printInfo.rightMargin = 0
        printInfo.orientation = pageW > pageH ? .landscape : .portrait
        printInfo.jobDisposition = .save
        printInfo.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = outputURL

        let op = webView.printOperation(with: printInfo)
        op.showsPrintPanel = false
        op.showsProgressPanel = false
        op.run()
        print("Rendered printed PDF -> \(outputURL.path)")
        exit(0)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fputs("Navigation failed: \(error.localizedDescription)\n", stderr)
        exit(1)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

let renderer = PDFRenderer(outputURL: outputPath, pageW: pageWidthPt, pageH: pageHeightPt, mode: mode)
renderer.load(url: inputPath)

RunLoop.main.run()
