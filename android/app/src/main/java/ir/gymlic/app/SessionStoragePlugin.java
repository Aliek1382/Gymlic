package ir.gymlic.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "GymlicSession")
public class SessionStoragePlugin extends Plugin {
    private static final String KEY_ALIAS = "ir.gymlic.app.session.v1";
    private static final String OFFLINE_KEY_ALIAS = "ir.gymlic.app.workout.offline.v1";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int MAX_OFFLINE_BYTES = 8 * 1024 * 1024;
    private String sessionId;

    private SharedPreferences session() {
        return getContext().getSharedPreferences("gymlic_session", Context.MODE_PRIVATE);
    }

    private KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    private SecretKey key(String alias) throws Exception {
        KeyStore store = keyStore();
        SecretKey existing = (SecretKey) store.getKey(alias, null);
        if (existing != null) return existing;

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
            alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    private String readToken() throws Exception {
        String encoded = session().getString("value", null);
        return encoded == null ? null : new String(decrypt(encoded, KEY_ALIAS, null), StandardCharsets.UTF_8);
    }

    private static String identify(String token) throws Exception {
        if (token == null) return null;
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(digest, Base64.NO_WRAP);
    }

    private String encrypt(byte[] data, String alias, String scope) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key(alias));
        if (scope != null) cipher.updateAAD(scope.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
            + Base64.encodeToString(cipher.doFinal(data), Base64.NO_WRAP);
    }

    private byte[] decrypt(String encoded, String alias, String scope) throws Exception {
        String[] parts = encoded.split(":", 2);
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key(alias), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        if (scope != null) cipher.updateAAD(scope.getBytes(StandardCharsets.UTF_8));
        return cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP));
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        sessionId = null;
        try {
            String token = readToken();
            sessionId = identify(token);
            JSObject result = new JSObject();
            result.put("token", token);
            result.put("sessionId", sessionId);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Session could not be opened.");
        }
    }

    @PluginMethod
    public synchronized void write(PluginCall call) {
        try {
            String token = call.getString("token");
            String nextId = identify(token);
            if (nextId == null || !nextId.equals(sessionId)) {
                sessionId = null;
                GymlicNotifications.clear(getContext());
                keyStore().deleteEntry(OFFLINE_KEY_ALIAS);
                offlineFile("snapshot").delete();
                offlineFile("workout-queue").delete();
            }
            boolean saved;
            if (token == null) {
                keyStore().deleteEntry(KEY_ALIAS);
                saved = session().edit().remove("value").commit();
            } else {
                String value = encrypt(token.getBytes(StandardCharsets.UTF_8), KEY_ALIAS, null);
                saved = session().edit().putString("value", value).commit();
            }
            if (!saved) throw new IllegalStateException("Session write failed");
            sessionId = nextId;
            JSObject result = new JSObject();
            result.put("sessionId", sessionId);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Session could not be saved.");
        }
    }

    private AtomicFile offlineFile(String name) {
        if (!"snapshot".equals(name) && !"workout-queue".equals(name)) {
            throw new IllegalArgumentException("Unknown offline store");
        }
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "gymlic-" + name + ".enc"));
    }

    private String offlineScope(PluginCall call, String name) {
        if (sessionId == null || !sessionId.equals(call.getString("sessionId"))) {
            throw new IllegalStateException("Inactive offline session");
        }
        return name + ":" + sessionId;
    }

    @PluginMethod
    public synchronized void readOffline(PluginCall call) {
        try {
            String name = call.getString("name");
            String scope = offlineScope(call, name);
            String encoded = new String(offlineFile(name).readFully(), StandardCharsets.UTF_8);
            byte[] data = decrypt(encoded, OFFLINE_KEY_ALIAS, scope);
            JSObject result = new JSObject();
            result.put("value", new String(data, StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (FileNotFoundException absent) {
            call.resolve(new JSObject());
        } catch (Exception error) {
            call.reject("Offline data could not be opened.");
        }
    }

    @PluginMethod
    public synchronized void writeOffline(PluginCall call) {
        try {
            String name = call.getString("name");
            String scope = offlineScope(call, name);
            AtomicFile file = offlineFile(name);
            String value = call.getString("value");
            if (value == null) {
                file.delete();
            } else {
                byte[] data = value.getBytes(StandardCharsets.UTF_8);
                if (data.length > MAX_OFFLINE_BYTES) throw new IllegalArgumentException("Offline store is full");
                byte[] encrypted = encrypt(data, OFFLINE_KEY_ALIAS, scope).getBytes(StandardCharsets.UTF_8);
                FileOutputStream output = file.startWrite();
                try {
                    output.write(encrypted);
                    file.finishWrite(output);
                } catch (Exception error) {
                    file.failWrite(output);
                    throw error;
                }
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Offline data could not be saved.");
        }
    }
}
