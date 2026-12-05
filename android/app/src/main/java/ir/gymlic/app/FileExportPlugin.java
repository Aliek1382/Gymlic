package ir.gymlic.app;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "GymlicFileExport")
public class FileExportPlugin extends Plugin {
    private static final int MAX_REPORT_BYTES = 5 * 1024 * 1024;
    private static final int MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
    private boolean selectingFile;

    @PluginMethod
    public void saveCsv(PluginCall call) {
        String filename = call.getString("filename", "");
        String content = call.getString("content", "");
        if (!filename.matches("gymlic-[a-z0-9-]+\\.csv") || content.isEmpty()
            || content.length() > MAX_REPORT_BYTES
            || content.getBytes(StandardCharsets.UTF_8).length > MAX_REPORT_BYTES) {
            call.reject("Invalid CSV export");
            return;
        }

        chooseDocument(call, filename, "text/csv", "csvChosen");
    }

    @PluginMethod
    public void saveReceipt(PluginCall call) {
        String format = call.getString("format", "");
        String content = call.getString("content", "");
        if ((!format.equals("pdf") && !format.equals("jpg")) || content.isEmpty()
            || content.length() > ((MAX_RECEIPT_BYTES + 2) / 3) * 4) {
            call.reject("Invalid receipt export");
            return;
        }

        chooseDocument(call, "gymlic-receipt." + format,
            format.equals("pdf") ? "application/pdf" : "image/jpeg", "receiptChosen");
    }

    private void chooseDocument(PluginCall call, String filename, String mime, String callback) {
        getBridge().executeOnMainThread(() -> {
            if (selectingFile) {
                call.reject("A file is already being exported");
                return;
            }

            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime)
                .putExtra(Intent.EXTRA_TITLE, filename);
            try {
                selectingFile = true;
                startActivityForResult(call, intent, callback);
            } catch (RuntimeException error) {
                selectingFile = false;
                call.reject("Cannot open the system file picker", error);
            }
        });
    }

    @ActivityCallback
    private void csvChosen(PluginCall call, ActivityResult result) {
        writeDocument(call, result, false);
    }

    @ActivityCallback
    private void receiptChosen(PluginCall call, ActivityResult result) {
        writeDocument(call, result, true);
    }

    private void writeDocument(PluginCall call, ActivityResult result, boolean receipt) {
        selectingFile = false;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }

        Intent data = result.getData();
        if (data == null || data.getData() == null || !"content".equals(data.getData().getScheme())) {
            call.reject("No document selected");
            return;
        }

        execute(() -> {
            try {
                String content = call.getString("content", "");
                byte[] bytes = receipt ? Base64.decode(content, Base64.NO_WRAP)
                    : content.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > (receipt ? MAX_RECEIPT_BYTES : MAX_REPORT_BYTES)) {
                    call.reject("Export is too large");
                    return;
                }
                try (OutputStream output = getContext().getContentResolver().openOutputStream(data.getData())) {
                    if (output == null) throw new IOException("Cannot open document");
                    output.write(bytes);
                }
            } catch (IOException | RuntimeException error) {
                call.reject("Cannot save document", error);
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }
}
