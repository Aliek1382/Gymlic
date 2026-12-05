package ir.gymlic.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

/** Resolve Next.js directory indexes on direct navigation and WebView restart. */
final class StaticExportWebViewClient extends BridgeWebViewClient {
    private final Bridge bridge;
    private final AssetManager assets;
    private final Uri localOrigin;

    StaticExportWebViewClient(Bridge bridge, AssetManager assets) {
        super(bridge);
        this.bridge = bridge;
        this.assets = assets;
        this.localOrigin = Uri.parse(bridge.getLocalUrl());
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (!request.isForMainFrame() || !"GET".equals(request.getMethod())
                || !localOrigin.getScheme().equals(url.getScheme())
                || !localOrigin.getAuthority().equals(url.getAuthority())
                || path == null || path.contains("..")
                || !path.matches("/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+/?")) {
            return super.shouldInterceptRequest(view, request);
        }

        String assetPath = path.matches("/join/[A-Za-z0-9_-]+/?")
            ? "public/join/_/index.html"
            : "public" + path + (path.endsWith("/") ? "" : "/") + "index.html";
        try {
            return html(assets.open(assetPath), 200, "OK");
        } catch (IOException missing) {
            try {
                return html(assets.open("public/404.html"), 404, "Not Found");
            } catch (IOException error) {
                return super.shouldInterceptRequest(view, request);
            }
        }
    }

    private WebResourceResponse html(InputStream stream, int status, String reason) {
        return new WebResourceResponse("text/html", "UTF-8", status, reason,
            Collections.singletonMap("Cache-Control", "no-store"), bridge.getLocalServer().getJavaScriptInjectedStream(stream));
    }
}
