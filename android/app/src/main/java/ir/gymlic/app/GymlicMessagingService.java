package ir.gymlic.app;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

public class GymlicMessagingService extends FirebaseMessagingService {
    @Override
    public void onCreate() {
        super.onCreate();
        FirebaseApp.initializeApp(this);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        int id = message.getMessageId() == null ? 1002 : message.getMessageId().hashCode();
        GymlicNotifications.showRemote(this, data.get("binding_id"), data.get("path"), "test".equals(data.get("kind")), id);
    }

    @Override
    public void onNewToken(String token) {
        GymlicNotifications.tokenChanged(this);
    }
}
