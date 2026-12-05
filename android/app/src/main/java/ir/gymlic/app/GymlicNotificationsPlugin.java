package ir.gymlic.app;

import android.Manifest;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name = "GymlicNotifications", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class GymlicNotificationsPlugin extends Plugin {
    @PluginMethod
    public void takeLaunchUrl(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            Intent intent = getActivity().getIntent();
            JSObject result = new JSObject();
            if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
                result.put("url", intent.getDataString());
                intent.setData(null);
            }
            call.resolve(result);
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("configured", GymlicNotifications.configured(getContext()));
        result.put("enabled", GymlicNotifications.enabled(getContext()));
        result.put("allowed", GymlicNotifications.allowed(getContext()));
        result.put("needsSync", GymlicNotifications.needsSync(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "permissionResult");
        } else {
            permissionResult(call);
        }
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        if (GymlicNotifications.allowed(getContext())) call.resolve();
        else call.reject("اجازهٔ نمایش اعلان را در تنظیمات اندروید فعال کنید.", "permission_denied");
    }

    @PluginMethod
    public void registration(PluginCall call) {
        if (!GymlicNotifications.allowed(getContext()) || FirebaseApp.initializeApp(getContext()) == null) {
            call.reject("ارسال اعلان اندروید در این نسخه آماده نیست.");
            return;
        }
        String binding = GymlicNotifications.bindingId(getContext());
        String deviceId = GymlicNotifications.deviceId(getContext());
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token -> {
            if (!binding.equals(GymlicNotifications.settings(getContext()).getString("bindingId", null))) {
                call.reject("نشست دستگاه تغییر کرده است.");
                return;
            }
            JSObject result = new JSObject();
            result.put("device_id", deviceId);
            result.put("binding_id", binding);
            result.put("registration_token", token);
            call.resolve(result);
        }).addOnFailureListener(error -> call.reject("اتصال به سرویس اعلان برقرار نشد."));
    }

    @PluginMethod
    public void activate(PluginCall call) {
        if (GymlicNotifications.activate(getContext(), call.getString("binding_id"))) call.resolve();
        else call.reject("نشست دستگاه تغییر کرده است.");
    }

    @PluginMethod
    public void deactivate(PluginCall call) {
        GymlicNotifications.clear(getContext());
        device(call);
    }

    @PluginMethod
    public void device(PluginCall call) {
        JSObject result = new JSObject();
        result.put("device_id", GymlicNotifications.deviceId(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void localTest(PluginCall call) {
        if (GymlicNotifications.show(getContext(), "/notifications", "اعلان آزمایشی روی این گوشی نمایش داده شد.", 1001)) call.resolve();
        else call.reject("اجازهٔ نمایش اعلان را در تنظیمات اندروید فعال کنید.");
    }
}
