package dev.gofarther.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.provider.ContactsContract;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * What a Mate does on this phone (coder/public/phone-tools.js asks; coder/container/gloopy-phonetools.mjs says what may be asked).
 * One method does one thing at a time: act({ act: "calendar.add", args }) → its result, or an error whose code says why.
 * Android's own permission question comes only from allow({ thing }), the first time that thing is wanted.
 * Times go both ways as this phone's local time: "2026-12-26T09:00", or "2026-12-26" for a whole day.
 */
@CapacitorPlugin(
    name = "PhoneTools",
    permissions = {
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
public class PhoneToolsPlugin extends Plugin {

    static final String ASK = "dev.gofarther.app.ASK";
    private static final long DAY = 24L * 3600 * 1000;
    private static final int MAX_FILES = 10;
    private static final int MAX_BYTES = 20 * 1024 * 1024;
    private final List<JSObject> waiting = new ArrayList<>();

    /** Why something was not done: the word the page passes on. */
    private static class Why extends Exception {

        Why(String code) {
            super(code);
        }
    }

    // ── WHAT THE PHONE ALLOWS ──

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private String stateOf(String thing) {
        switch (thing) {
            case "calendar":
                if (granted(Manifest.permission.READ_CALENDAR) && granted(Manifest.permission.WRITE_CALENDAR)) return "on";
                break;
            case "contacts":
                if (granted(Manifest.permission.READ_CONTACTS)) return "on";
                break;
            case "location":
                // (The person may give only the rough place: that is enough.)
                if (granted(Manifest.permission.ACCESS_COARSE_LOCATION)) return "on";
                break;
            case "alarm":
                return new Intent(AlarmClock.ACTION_SET_ALARM).resolveActivity(getContext().getPackageManager()) == null ? "no" : "on";
            case "photo":
            case "open":
                return "on";
            default:
                return "no"; // (Android has no reminders of its own.)
        }
        return getPermissionState(thing) == PermissionState.DENIED ? "denied" : "ask";
    }

    @PluginMethod
    public void state(PluginCall call) {
        JSObject things = new JSObject();
        for (String t : new String[] { "calendar", "contacts", "reminders", "alarm", "location", "photo", "open" }) things.put(t, stateOf(t));
        JSObject r = new JSObject();
        String maker = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
        String model = Build.MODEL == null ? "" : Build.MODEL;
        r.put("name", model.toLowerCase(Locale.ROOT).startsWith(maker.toLowerCase(Locale.ROOT)) ? model : (maker + " " + model).trim());
        try {
            r.put("app", getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0).versionName);
        } catch (PackageManager.NameNotFoundException e) {
            r.put("app", "");
        }
        r.put("things", things);
        call.resolve(r);
    }

    @PluginMethod
    public void allow(PluginCall call) {
        String thing = call.getString("thing", "");
        if ("ask".equals(stateOf(thing))) requestPermissionForAlias(thing, call, "answered");
        else answered(call);
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        if (call == null) return;
        JSObject r = new JSObject();
        String s = stateOf(call.getString("thing", ""));
        r.put("state", "ask".equals(s) ? "denied" : s);
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    // ── ONE THING, DONE ──

    @PluginMethod
    public void act(PluginCall call) {
        String act = call.getString("act", "");
        JSObject a = call.getObject("args", new JSObject());
        String thing = act.contains(".") ? act.substring(0, act.indexOf('.')) : act;
        if (!"on".equals(stateOf(thing))) {
            call.reject("denied", "no".equals(stateOf(thing)) ? "no" : "denied");
            return;
        }
        try {
            switch (act) {
                case "calendar.see":
                    call.resolve(events(a));
                    break;
                case "calendar.add":
                    call.resolve(addEvent(a));
                    break;
                case "calendar.change":
                    call.resolve(changeEvent(a));
                    break;
                case "calendar.delete":
                    call.resolve(deleteEvent(a));
                    break;
                case "contacts.find":
                    call.resolve(people(a));
                    break;
                case "alarm.alarm":
                case "alarm.timer":
                    call.resolve(alarm(act, a));
                    break;
                case "location.now":
                    place(call);
                    break;
                case "open.map":
                case "open.call":
                case "open.message":
                    call.resolve(open(act, a));
                    break;
                default:
                    throw new Why("no");
            }
        } catch (Why e) {
            call.reject(e.getMessage(), e.getMessage());
        } catch (SecurityException e) {
            call.reject("denied", "denied");
        } catch (Exception e) {
            call.reject("failed", "failed");
        }
    }

    private static SimpleDateFormat format(String pattern, boolean utc) {
        SimpleDateFormat f = new SimpleDateFormat(pattern, Locale.ROOT);
        f.setLenient(false);
        if (utc) f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f;
    }

    private static boolean wholeDay(String s) {
        return s.length() == 10;
    }

    /** A local time in milliseconds; a whole day as the calendar keeps it, at midnight UTC (`utcDay`) or here. */
    private static long millis(String s, boolean utcDay) throws ParseException {
        Date d = wholeDay(s) ? format("yyyy-MM-dd", utcDay).parse(s) : format("yyyy-MM-dd'T'HH:mm", false).parse(s);
        if (d == null) throw new ParseException(s, 0);
        return d.getTime();
    }

    private static String words(long at, boolean day) {
        return day ? format("yyyy-MM-dd", true).format(new Date(at)) : format("yyyy-MM-dd'T'HH:mm", false).format(new Date(at));
    }

    /** When an event starts, with its time: a whole day starts at midnight here (the calendar keeps it at midnight UTC). */
    private static String startWords(long at, boolean day) {
        return day ? words(at, true) + "T00:00" : words(at, false);
    }

    // ── CALENDAR ──

    private JSObject events(JSObject a) throws ParseException {
        String query = a.getString("query", "");
        String from = a.getString("from", "");
        String to = a.getString("to", "");
        long now = System.currentTimeMillis();
        long begin = from.isEmpty() ? now - 31 * DAY : millis(from, false);
        long end = to.isEmpty() ? (from.isEmpty() ? now : begin) + 366 * DAY : millis(to, false) + (wholeDay(to) ? DAY : 0);
        Uri.Builder b = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(b, begin);
        ContentUris.appendId(b, end);
        String[] want = {
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.DESCRIPTION,
            CalendarContract.Instances.CALENDAR_DISPLAY_NAME,
            CalendarContract.Instances.RRULE,
            CalendarContract.Instances.CALENDAR_ACCESS_LEVEL
        };
        JSArray list = new JSArray();
        boolean more = false;
        String find = query.toLowerCase(Locale.getDefault());
        try (
            Cursor c = getContext()
                .getContentResolver()
                .query(b.build(), want, CalendarContract.Instances.VISIBLE + "=1", null, CalendarContract.Instances.BEGIN + " ASC")
        ) {
            while (c != null && c.moveToNext()) {
                String text = (c.getString(1) + " " + c.getString(5) + " " + c.getString(6)).toLowerCase(Locale.getDefault());
                if (!find.isEmpty() && !text.contains(find)) continue;
                boolean day = c.getInt(4) == 1;
                // (Instances counts whole days in UTC: one that only touches the range by the time zone is left out.)
                if (day && !from.isEmpty() && c.getLong(3) <= millis(from.substring(0, 10), true)) continue;
                if (list.length() >= 200) {
                    more = true;
                    break;
                }
                JSObject e = new JSObject();
                e.put("id", String.valueOf(c.getLong(0)));
                e.put("title", c.getString(1));
                e.put("start", words(c.getLong(2), day));
                e.put("end", words(day ? Math.max(c.getLong(2), c.getLong(3) - DAY) : c.getLong(3), day));
                e.put("place", c.getString(5));
                e.put("notes", c.getString(6));
                e.put("calendar", c.getString(7));
                e.put("repeats", c.getString(8) != null && !c.getString(8).isEmpty());
                e.put("fixed", c.getInt(9) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR);
                list.put(e);
            }
        }
        JSObject r = new JSObject();
        r.put("events", list);
        r.put("more", more);
        return r;
    }

    /** The calendar to write in: the one named, else the person's main one, else the first that can be written in. → { id, name } */
    private String[] calendar(String name) throws Why {
        String[] want = { CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CalendarContract.Calendars.IS_PRIMARY };
        String which = CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=" + CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR + " AND " + CalendarContract.Calendars.VISIBLE + "=1";
        String[] first = null;
        try (Cursor c = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, want, which, null, CalendarContract.Calendars._ID + " ASC")) {
            while (c != null && c.moveToNext()) {
                String[] one = { String.valueOf(c.getLong(0)), c.getString(1) };
                if (!name.isEmpty()) {
                    if (name.equalsIgnoreCase(one[1])) return one;
                } else if (c.getInt(2) == 1) return one;
                else if (first == null) first = one;
            }
        }
        if (first == null) throw new Why("calendar");
        return first;
    }

    private static void put(ContentValues v, String column, JSObject a, String key) {
        String s = a.getString(key);
        if (s != null) v.put(column, s);
    }

    private static void putTimes(ContentValues v, String start, String end, long last) throws ParseException {
        boolean day = wholeDay(start);
        long from = millis(start, true);
        long to = end.isEmpty() ? from + (day ? DAY : last) : millis(end, true) + (day ? DAY : 0);
        v.put(CalendarContract.Events.DTSTART, from);
        v.put(CalendarContract.Events.DTEND, to);
        v.put(CalendarContract.Events.ALL_DAY, day ? 1 : 0);
        v.put(CalendarContract.Events.EVENT_TIMEZONE, day ? "UTC" : TimeZone.getDefault().getID());
    }

    private void alert(long event, JSObject a) {
        if (!a.has("alert")) return;
        ContentResolver to = getContext().getContentResolver();
        to.delete(CalendarContract.Reminders.CONTENT_URI, CalendarContract.Reminders.EVENT_ID + "=?", new String[] { String.valueOf(event) });
        ContentValues v = new ContentValues();
        v.put(CalendarContract.Reminders.EVENT_ID, event);
        v.put(CalendarContract.Reminders.MINUTES, a.optInt("alert", 10));
        v.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
        to.insert(CalendarContract.Reminders.CONTENT_URI, v);
    }

    private JSObject addEvent(JSObject a) throws Why, ParseException {
        String[] in = calendar(a.getString("calendar", ""));
        ContentValues v = new ContentValues();
        v.put(CalendarContract.Events.CALENDAR_ID, Long.parseLong(in[0]));
        put(v, CalendarContract.Events.TITLE, a, "title");
        put(v, CalendarContract.Events.EVENT_LOCATION, a, "place");
        put(v, CalendarContract.Events.DESCRIPTION, a, "notes");
        putTimes(v, a.getString("start", ""), a.getString("end", ""), 3600 * 1000);
        Uri made = getContext().getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
        if (made == null) throw new Why("failed");
        long id = ContentUris.parseId(made);
        alert(id, a);
        JSObject r = new JSObject();
        r.put("id", String.valueOf(id));
        r.put("calendar", in[1]);
        return r;
    }

    /** An event that may be changed here: there, not repeating, with no guests, in a calendar this phone writes in. → { start, end, all day } */
    private long[] mine(String id) throws Why {
        if (!id.matches("\\d{1,18}")) throw new Why("gone");
        String[] want = {
            CalendarContract.Events.DTSTART,
            CalendarContract.Events.DTEND,
            CalendarContract.Events.RRULE,
            CalendarContract.Events.RDATE,
            CalendarContract.Events.ORIGINAL_ID,
            CalendarContract.Events.CALENDAR_ACCESS_LEVEL,
            CalendarContract.Events.OWNER_ACCOUNT,
            CalendarContract.Events.ALL_DAY
        };
        ContentResolver from = getContext().getContentResolver();
        String owner;
        long[] times;
        try (
            Cursor c = from.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, Long.parseLong(id)), want, CalendarContract.Events.DELETED + "=0", null, null)
        ) {
            if (c == null || !c.moveToFirst()) throw new Why("gone");
            for (int i = 2; i <= 4; i++) if (c.getString(i) != null && !c.getString(i).isEmpty()) throw new Why("repeats");
            if (c.getInt(5) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR) throw new Why("fixed");
            times = new long[] { c.getLong(0), c.getLong(1), c.getInt(7) };
            owner = c.getString(6);
        }
        try (
            Cursor c = from.query(
                CalendarContract.Attendees.CONTENT_URI,
                new String[] { CalendarContract.Attendees.ATTENDEE_EMAIL },
                CalendarContract.Attendees.EVENT_ID + "=?",
                new String[] { id },
                null
            )
        ) {
            while (c != null && c.moveToNext()) if (owner == null || !owner.equalsIgnoreCase(c.getString(0))) throw new Why("guests");
        }
        return times;
    }

    private JSObject changeEvent(JSObject a) throws Why, ParseException {
        String id = a.getString("id", "");
        long[] was = mine(id);
        ContentValues v = new ContentValues();
        put(v, CalendarContract.Events.TITLE, a, "title");
        put(v, CalendarContract.Events.EVENT_LOCATION, a, "place");
        put(v, CalendarContract.Events.DESCRIPTION, a, "notes");
        String start = a.getString("start", "");
        String end = a.getString("end", "");
        long last = was[2] == 1 ? 3600 * 1000 : Math.max(0, was[1] - was[0]);
        // (Only a new start: it lasts as long as before. Only a new end: it starts when it did.)
        if (!start.isEmpty()) putTimes(v, start, end, last);
        else if (!end.isEmpty()) {
            String began = startWords(was[0], was[2] == 1);
            if (millis(end, true) < millis(began, true)) throw new Why("past");
            putTimes(v, began, end, last);
        }
        Uri at = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, Long.parseLong(id));
        if (v.size() > 0 && getContext().getContentResolver().update(at, v, null, null) < 1) throw new Why("gone");
        alert(Long.parseLong(id), a);
        JSObject r = new JSObject();
        r.put("id", id);
        return r;
    }

    private JSObject deleteEvent(JSObject a) throws Why {
        String id = a.getString("id", "");
        mine(id);
        Uri at = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, Long.parseLong(id));
        if (getContext().getContentResolver().delete(at, null, null) < 1) throw new Why("gone");
        return new JSObject();
    }

    // ── CONTACTS ──

    private JSObject people(JSObject a) {
        boolean all = a.optBoolean("all", false);
        int most = all ? 300 : 25;
        Uri from = all
            ? ContactsContract.Contacts.CONTENT_URI
            : Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(a.getString("name", "")));
        ContentResolver to = getContext().getContentResolver();
        Map<String, JSObject> found = new LinkedHashMap<>();
        boolean more = false;
        String[] want = { ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY };
        try (Cursor c = to.query(from, want, null, null, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY + " ASC")) {
            while (c != null && c.moveToNext()) {
                if (found.size() >= most) {
                    more = true;
                    break;
                }
                JSObject p = new JSObject();
                p.put("name", c.getString(1));
                found.put(c.getString(0), p);
            }
        }
        JSArray list = new JSArray();
        for (Map.Entry<String, JSObject> e : found.entrySet()) {
            // (The whole list is names only.)
            if (!all) details(to, e.getKey(), e.getValue());
            list.put(e.getValue());
        }
        JSObject r = new JSObject();
        r.put("people", list);
        r.put("more", more);
        return r;
    }

    private void details(ContentResolver from, String id, JSObject p) {
        JSArray phones = new JSArray();
        JSArray emails = new JSArray();
        String[] want = { ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1 };
        try (Cursor c = from.query(ContactsContract.Data.CONTENT_URI, want, ContactsContract.Data.CONTACT_ID + "=?", new String[] { id }, null)) {
            while (c != null && c.moveToNext()) {
                String kind = c.getString(0);
                String value = c.getString(1);
                if (value == null) continue;
                if (ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE.equals(kind)) phones.put(value);
                else if (ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE.equals(kind)) emails.put(value);
                else if (ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE.equals(kind)) p.put("company", value);
            }
        }
        p.put("phones", phones);
        p.put("emails", emails);
    }

    // ── ALARMS AND TIMERS ── handed to the phone's own Clock app, which says nothing back.

    private JSObject alarm(String act, JSObject a) throws Why, ParseException {
        Intent i;
        if ("alarm.timer".equals(act)) {
            i = new Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, Math.max(1, Math.min(86400, a.optInt("seconds", 60))));
        } else {
            long at = millis(a.getString("at", ""), false);
            long now = System.currentTimeMillis();
            if (at <= now || at > now + DAY) throw new Why("past");
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(at);
            i = new Intent(AlarmClock.ACTION_SET_ALARM)
                .putExtra(AlarmClock.EXTRA_HOUR, c.get(Calendar.HOUR_OF_DAY))
                .putExtra(AlarmClock.EXTRA_MINUTES, c.get(Calendar.MINUTE));
        }
        String label = a.getString("label", "");
        if (!label.isEmpty()) i.putExtra(AlarmClock.EXTRA_MESSAGE, label);
        i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        start(i, "clock");
        JSObject r = new JSObject();
        r.put("handed", true);
        return r;
    }

    private void start(Intent i, String none) throws Why {
        try {
            getActivity().startActivity(i);
        } catch (ActivityNotFoundException e) {
            throw new Why(none);
        }
    }

    // ── A MAP, A CALL OR A MESSAGE, READY ── the person presses the last button.

    private JSObject open(String act, JSObject a) throws Why {
        Intent i;
        if ("open.map".equals(act)) {
            String q = Uri.encode(a.getString("place", ""));
            i = new Intent(Intent.ACTION_VIEW, Uri.parse(a.optBoolean("directions", false) ? "https://www.google.com/maps/dir/?api=1&destination=" + q : "geo:0,0?q=" + q));
        } else {
            String to = a.getString("to", "");
            if (!to.matches("\\+?\\d{2,16}")) throw new Why("failed");
            // (ACTION_DIAL only shows the number; ACTION_CALL, which would ring, is never used.)
            if ("open.call".equals(act)) i = new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", to, null));
            else i = new Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", to, null)).putExtra("sms_body", a.getString("text", ""));
        }
        start(i, "app");
        return new JSObject();
    }

    // ── WHERE THE PHONE IS, ONCE ──

    private void place(PluginCall call) throws Why {
        LocationManager m = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (m == null) throw new Why("place");
        boolean fine = granted(Manifest.permission.ACCESS_FINE_LOCATION);
        List<String> on = new ArrayList<>();
        for (String p : new String[] { Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? LocationManager.FUSED_PROVIDER : "", LocationManager.NETWORK_PROVIDER, fine ? LocationManager.GPS_PROVIDER : "" }) {
            if (!p.isEmpty() && m.getAllProviders().contains(p) && m.isProviderEnabled(p)) on.add(p);
        }
        if (on.isEmpty()) throw new Why("place");
        Handler main = new Handler(Looper.getMainLooper());
        boolean[] done = { false };
        Location[] last = { null };
        LocationListener[] ears = { null };
        // (Only on the main thread from here on, so it answers once.)
        Runnable end = () -> {
            if (done[0]) return;
            done[0] = true;
            m.removeUpdates(ears[0]);
            Location l = last[0];
            if (l == null) {
                call.reject("place", "place");
                return;
            }
            JSObject r = new JSObject();
            r.put("lat", l.getLatitude());
            r.put("lon", l.getLongitude());
            if (l.hasAccuracy()) r.put("accuracy", (double) l.getAccuracy());
            call.resolve(r);
        };
        ears[0] = new LocationListener() {
            @Override
            public void onLocationChanged(Location l) {
                if (last[0] == null || l.getAccuracy() < last[0].getAccuracy()) last[0] = l;
                if (l.getAccuracy() <= 60 || !fine) end.run();
            }

            // (Android before 11 calls these, and has no answer of its own for them.)
            @Override
            public void onStatusChanged(String p, int s, Bundle b) {}

            @Override
            public void onProviderEnabled(String p) {}

            @Override
            public void onProviderDisabled(String p) {}
        };
        main.post(() -> {
            try {
                for (String p : on) m.requestLocationUpdates(p, 0, 0, ears[0], Looper.getMainLooper());
            } catch (SecurityException e) {
                done[0] = true;
                call.reject("denied", "denied");
            }
        });
        main.postDelayed(end, 12000);
    }

    // ── FROM OTHER APPS ── a share, or a shortcut of this app's icon. Kept here until the page asks (intake).

    @Override
    public void load() {
        Intent i = getActivity().getIntent();
        // (Opened again from the list of recent apps: Android gives the old share once more.)
        if (i != null && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) take(i);
    }

    @Override
    protected void handleOnNewIntent(Intent i) {
        super.handleOnNewIntent(i);
        take(i);
    }

    private void take(Intent i) {
        String what = i.getAction();
        boolean many = Intent.ACTION_SEND_MULTIPLE.equals(what);
        if (ASK.equals(what)) {
            JSObject x = new JSObject();
            x.put("kind", "ask");
            x.put("text", "");
            x.put("mate", i.getStringExtra("mate"));
            add(x);
        } else if (many || Intent.ACTION_SEND.equals(what)) {
            CharSequence said = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            CharSequence about = i.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
            String text = said == null ? "" : said.toString();
            if (about != null && text.matches("\\S+") && !about.toString().trim().isEmpty()) text = about.toString().trim() + "\n" + text;
            List<Uri> files = new ArrayList<>();
            if (many) {
                ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (l != null) files.addAll(l);
            } else {
                Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) files.add(u);
            }
            String all = text;
            new Thread(() -> add(shared(all, files))).start();
        } else return;
        // (Used: a page that loads again does not get it twice.)
        i.setAction(Intent.ACTION_MAIN);
    }

    private void add(JSObject x) {
        synchronized (waiting) {
            waiting.add(x);
            while (waiting.size() > 5) waiting.remove(0);
        }
        notifyListeners("intake", new JSObject());
    }

    private JSObject shared(String text, List<Uri> from) {
        JSArray files = new JSArray();
        int room = MAX_BYTES;
        int left = 0;
        for (Uri u : from) {
            JSObject f = files.length() < MAX_FILES ? file(u, room) : null;
            if (f == null) {
                left++;
                continue;
            }
            room -= f.optInt("size", 0);
            files.put(f);
        }
        JSObject x = new JSObject();
        x.put("kind", "share");
        x.put("text", text.length() > 20000 ? text.substring(0, 20000) : text);
        x.put("files", files);
        x.put("left", left);
        return x;
    }

    /** One shared file, or null. Only what another app hands over through its own door: never a path, nor one of this app's files. */
    private JSObject file(Uri u, int room) {
        String host = u.getAuthority();
        if (!ContentResolver.SCHEME_CONTENT.equals(u.getScheme()) || host == null || host.contains(getContext().getPackageName())) return null;
        ContentResolver from = getContext().getContentResolver();
        String name = "file";
        try (Cursor c = from.query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
        } catch (Exception e) {
            name = "file";
        }
        try (InputStream in = from.openInputStream(u)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[64 * 1024];
            for (int n; (n = in.read(b)) > 0; ) {
                if (out.size() + n > room) return null;
                out.write(b, 0, n);
            }
            JSObject f = new JSObject();
            f.put("name", name);
            f.put("type", from.getType(u));
            f.put("size", out.size());
            f.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            return f;
        } catch (Exception e) {
            return null;
        }
    }

    @PluginMethod
    public void intake(PluginCall call) {
        JSArray l = new JSArray();
        synchronized (waiting) {
            for (JSObject x : waiting) l.put(x);
            waiting.clear();
        }
        JSObject r = new JSObject();
        r.put("items", l);
        call.resolve(r);
    }

    /** The Mates by name, on the app icon's own menu under "Ask Mate": the first three, when there are several. */
    @PluginMethod
    public void mates(PluginCall call) {
        JSONArray list = call.getArray("list", new JSArray());
        List<ShortcutInfoCompat> l = new ArrayList<>();
        try {
            for (int k = 0; list.length() > 1 && k < list.length() && l.size() < 3; k++) {
                String id = list.getJSONObject(k).getString("id");
                String name = list.getJSONObject(k).getString("name").trim();
                if (name.isEmpty() || !id.matches("[\\w-]{1,60}")) continue;
                Intent i = new Intent(getContext(), MainActivity.class).setAction(ASK).putExtra("mate", id);
                l.add(
                    new ShortcutInfoCompat.Builder(getContext(), "mate-" + id)
                        .setShortLabel(name)
                        .setIcon(IconCompat.createWithResource(getContext(), R.drawable.ic_shortcut_mate))
                        .setIntent(i)
                        .build()
                );
            }
            ShortcutManagerCompat.setDynamicShortcuts(getContext(), l);
        } catch (JSONException | IllegalArgumentException | IllegalStateException e) {
            // (The icon's menu keeps what it had.)
        }
        call.resolve();
    }
}
