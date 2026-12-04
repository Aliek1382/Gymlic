package ir.gymlic.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "GymlicSession")
public class SessionStoragePlugin extends Plugin {
    private static final String KEY_ALIAS = "ir.gymlic.app.session.v1";
    private static final String CIPHER = "AES/GCM/NoPadding";

    private SharedPreferences session() {
        return getContext().getSharedPreferences("gymlic_session", Context.MODE_PRIVATE);
    }

    private KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    private SecretKey key() throws Exception {
        KeyStore store = keyStore();
        SecretKey existing = (SecretKey) store.getKey(KEY_ALIAS, null);
        if (existing != null) return existing;

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    @PluginMethod
    public void read(PluginCall call) {
        String encoded = session().getString("value", null);
        JSObject result = new JSObject();
        if (encoded == null) {
            call.resolve(result);
            return;
        }
        try {
            String[] parts = encoded.split(":", 2);
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            byte[] plaintext = cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP));
            result.put("token", new String(plaintext, StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Session could not be opened.");
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        try {
            String token = call.getString("token");
            boolean saved;
            if (token == null) {
                keyStore().deleteEntry(KEY_ALIAS);
                saved = session().edit().remove("value").commit();
            } else {
                Cipher cipher = Cipher.getInstance(CIPHER);
                cipher.init(Cipher.ENCRYPT_MODE, key());
                byte[] ciphertext = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
                String value = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
                saved = session().edit().putString("value", value).commit();
            }
            if (saved) call.resolve();
            else call.reject("Session could not be saved.");
        } catch (Exception error) {
            call.reject("Session could not be saved.");
        }
    }
}
