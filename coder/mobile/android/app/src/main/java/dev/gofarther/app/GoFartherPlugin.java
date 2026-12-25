package dev.gofarther.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

/** The two things the page needs from Android that no ready-made plugin gives it (coder/public/phone-app.js). */
@CapacitorPlugin(name = "GoFarther")
public class GoFartherPlugin extends Plugin {

    /**
     * push: whether notifications can work here: this build has its Firebase settings (google-services.json; asking the push
     * plugin to register without them would close the app) and the phone has Google's services, which carry them. Without
     * either the page never offers them, and everything else works the same.
     */
    @PluginMethod
    public void info(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject r = new JSObject();
        r.put("push", id != 0 && hasGoogle());
        r.put("save", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        call.resolve(r);
    }

    /** Whether this phone has Google's services, switched on (the manifest's queries let the app see that one package). */
    private boolean hasGoogle() {
        try {
            return getContext().getPackageManager().getApplicationInfo("com.google.android.gms", 0).enabled;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    /** Puts a file a chat made in the phone's Downloads: { name, type, data (base64) }. Android 10 and newer, no permission needed. */
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name", "file");
        String type = call.getString("type", "application/octet-stream");
        String data = call.getString("data");
        if (data == null) {
            call.reject("no file");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("not on this Android");
            return;
        }
        ContentResolver to = getContext().getContentResolver();
        Uri at = null;
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            at = to.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (at == null) throw new java.io.IOException("Downloads could not be opened");
            try (OutputStream out = to.openOutputStream(at)) {
                if (out == null) throw new java.io.IOException("Downloads could not be opened");
                out.write(Base64.decode(data, Base64.DEFAULT));
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            to.update(at, done, null, null);
            call.resolve();
        } catch (Exception e) {
            if (at != null) to.delete(at, null, null);
            call.reject("The file could not be saved.", e);
        }
    }
}
