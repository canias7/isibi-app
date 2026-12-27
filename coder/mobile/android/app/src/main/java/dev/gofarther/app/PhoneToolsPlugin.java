package dev.gofarther.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentProviderOperation;
import android.content.ContentProviderResult;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.OperationApplicationException;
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
import android.os.RemoteException;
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
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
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
        // (Asked only when a contact is first added, changed or deleted.)
        @Permission(alias = "contactsWrite", strings = { Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS }),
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
            case "contactsWrite":
                if (granted(Manifest.permission.READ_CONTACTS) && granted(Manifest.permission.WRITE_CONTACTS)) return "on";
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

    /** What came after the first phone apps with these tools: the page asks for these only when the app says it knows them (state). */
    private static final String[] NEWER = { "contacts.add", "contacts.change", "contacts.delete" };

    /** What an act needs of the phone: its thing, or for writing in the contacts more than looking. */
    private static String needs(String thing, String act) {
        for (String x : NEWER) if (x.equals(act)) return "contactsWrite";
        return thing;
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
        JSObject acts = new JSObject();
        for (String x : NEWER) acts.put(x, stateOf(needs("contacts", x)));
        r.put("acts", acts);
        call.resolve(r);
    }

    @PluginMethod
    public void allow(PluginCall call) {
        String thing = needs(call.getString("thing", ""), call.getString("act", ""));
        if ("ask".equals(stateOf(thing))) requestPermissionForAlias(thing, call, "answered");
        else answered(call);
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        if (call == null) return;
        JSObject r = new JSObject();
        String s = stateOf(needs(call.getString("thing", ""), call.getString("act", "")));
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
        thing = needs(thing, act);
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
                case "contacts.add":
                    call.resolve(addPerson(a));
                    break;
                case "contacts.change":
                    call.resolve(changePerson(a));
                    break;
                case "contacts.delete":
                    call.resolve(deletePerson(a));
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

    private static final Uri DATA = ContactsContract.Data.CONTENT_URI;
    private static final String PHONE = ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE;
    private static final String EMAIL = ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE;
    private static final String NAME = ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE;
    private static final String COMPANY = ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE;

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

    /** The company, numbers and addresses of a person, and their id with a mark of all of it. */
    private void details(ContentResolver from, String id, JSObject p) {
        JSArray phones = new JSArray();
        JSArray emails = new JSArray();
        String company = "";
        String[] want = { ContactsContract.Data.MIMETYPE, ContactsContract.Data.DATA1 };
        try (Cursor c = from.query(DATA, want, ContactsContract.Data.CONTACT_ID + "=?", new String[] { id }, ContactsContract.Data._ID + " ASC")) {
            while (c != null && c.moveToNext()) {
                String kind = c.getString(0);
                String value = c.getString(1);
                if (value == null || value.isEmpty()) continue;
                if (PHONE.equals(kind)) phones.put(value);
                else if (EMAIL.equals(kind)) emails.put(value);
                else if (COMPANY.equals(kind) && company.isEmpty()) company = value;
            }
        }
        if (!company.isEmpty()) p.put("company", company);
        p.put("phones", phones);
        p.put("emails", emails);
        p.put("id", mark(p.getString("name", "") + "\n" + company + "\n" + phones + "\n" + emails) + "~" + id);
    }

    /** How a person was when they were looked at, in a few letters: a later change of anything a Mate saw gives others. */
    private static String mark(String all) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(all.getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < 6; i++) s.append(String.format(Locale.ROOT, "%02x", h[i]));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // (Every Android has it.)
        }
    }

    /** The same words, whatever their spaces, signs and capitals (the page cleans what it passes on). */
    private static boolean same(String x, String y) {
        String a = x.replaceAll("[^\\p{L}\\p{N}]+", "").toLowerCase(Locale.ROOT);
        String b = y.replaceAll("[^\\p{L}\\p{N}]+", "").toLowerCase(Locale.ROOT);
        return a.isEmpty() && b.isEmpty() ? x.trim().equals(y.trim()) : a.equals(b);
    }

    private static boolean sameNumber(String x, String y) {
        String a = x.replaceAll("[^\\p{N}+*#,;]+", "");
        return a.isEmpty() ? same(x, y) : a.equals(y.replaceAll("[^\\p{N}+*#,;]+", ""));
    }

    /** One person as they are now, or null: { name, company, phones, emails, id }. */
    private JSObject person(ContentResolver from, String id) {
        String[] want = { ContactsContract.Contacts.DISPLAY_NAME_PRIMARY };
        try (Cursor c = from.query(ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, Long.parseLong(id)), want, null, null, null)) {
            if (c == null || !c.moveToFirst()) return null;
            JSObject p = new JSObject();
            p.put("name", c.getString(0));
            details(from, id, p);
            return p;
        }
    }

    /** The person an earlier look gave, still as they were then: else nothing is written. → their id on this phone */
    private String same(ContentResolver from, JSObject a) throws Why {
        String given = a.getString("id", "");
        if (!given.matches("[0-9a-f]{12}~\\d{1,18}")) throw new Why("gone");
        String id = given.substring(13);
        JSObject now = person(from, id);
        if (now == null) throw new Why("gone");
        if (!given.equals(now.getString("id")) || !same(now.getString("name", ""), a.getString("who", ""))) throw new Why("changed");
        if (a.has("company") && !same(now.getString("company", ""), a.getString("company_was", ""))) throw new Why("changed");
        return id;
    }

    private static List<String> texts(JSObject a, String key) {
        List<String> l = new ArrayList<>();
        JSONArray from = a.optJSONArray(key);
        for (int i = 0; from != null && i < from.length(); i++) if (!from.optString(i).isEmpty()) l.add(from.optString(i));
        return l;
    }

    /** The people with this very name, or with one of these numbers. */
    private JSArray alike(ContentResolver from, String name, List<String> phones) {
        Set<String> ids = new LinkedHashSet<>();
        String[] want = { ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY };
        try (Cursor c = from.query(Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(name)), want, null, null, null)) {
            while (c != null && c.moveToNext()) if (c.getString(1) != null && same(c.getString(1), name)) ids.add(c.getString(0));
        }
        // (By the phone's own way to tell who calls: with or without the country's number.)
        String[] whose = { ContactsContract.PhoneLookup.CONTACT_ID };
        for (String p : phones) {
            try (Cursor c = from.query(Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(p)), whose, null, null, null)) {
                while (c != null && c.moveToNext()) ids.add(c.getString(0));
            }
        }
        JSArray l = new JSArray();
        for (String id : ids) {
            JSObject p = l.length() < 10 ? person(from, id) : null;
            if (p != null) l.put(p);
        }
        return l;
    }

    /**
     * The account a new person goes in, or null for the phone's own choice. From Android 16 on the phone has a default account, used when
     * none is named. Before, one named nowhere would stay on this phone only: then it is the account most of the person's contacts are in.
     */
    private String[] account(ContentResolver from) {
        if (Build.VERSION.SDK_INT >= 36) {
            try {
                if (
                    ContactsContract.RawContacts.DefaultAccount.getDefaultAccountForNewContacts(from).getState() !=
                    ContactsContract.RawContacts.DefaultAccount.DefaultAccountAndState.DEFAULT_ACCOUNT_STATE_NOT_SET
                ) return null;
            } catch (RuntimeException e) {
                return null;
            }
        }
        // (Only the part that gives a person their name: what a chat app hangs on to them is not a place to write.)
        Set<String> named = new HashSet<>();
        try (Cursor c = from.query(ContactsContract.Contacts.CONTENT_URI, new String[] { ContactsContract.Contacts.NAME_RAW_CONTACT_ID }, null, null, null)) {
            while (c != null && c.moveToNext()) named.add(c.getString(0));
        }
        String[] want = { ContactsContract.RawContacts._ID, ContactsContract.RawContacts.ACCOUNT_NAME, ContactsContract.RawContacts.ACCOUNT_TYPE, ContactsContract.RawContacts.DATA_SET };
        String which = ContactsContract.RawContacts.DELETED + "=0 AND " + ContactsContract.RawContacts.RAW_CONTACT_IS_READ_ONLY + "=0";
        Map<String, Integer> count = new LinkedHashMap<>();
        Map<String, String[]> is = new LinkedHashMap<>();
        String most = "";
        try (Cursor c = from.query(ContactsContract.RawContacts.CONTENT_URI, want, which, null, null)) {
            while (c != null && c.moveToNext()) {
                if (!named.contains(c.getString(0)) || (c.getString(3) != null && !c.getString(3).isEmpty())) continue;
                String[] one = { c.getString(1), c.getString(2) };
                String key = one[0] + "\n" + one[1];
                Integer n = count.get(key);
                count.put(key, n == null ? 1 : n + 1);
                is.put(key, one);
                if (most.isEmpty() || count.get(key) > count.get(most)) most = key;
            }
        }
        String[] best = most.isEmpty() ? null : is.get(most);
        return best == null || best[0] == null || best[1] == null ? null : best;
    }

    private static ContentProviderOperation.Builder row(String raw, String kind) {
        // (`raw` empty: a new person's, made just before in the same go.)
        ContentProviderOperation.Builder b = ContentProviderOperation.newInsert(DATA).withValue(ContactsContract.Data.MIMETYPE, kind);
        return raw.isEmpty() ? b.withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0) : b.withValue(ContactsContract.Data.RAW_CONTACT_ID, Long.parseLong(raw));
    }

    /** A new number or address. (What kind it is was not said, so nothing is claimed.) */
    private static ContentProviderOperation line(String raw, String kind, String value) {
        int other = PHONE.equals(kind) ? ContactsContract.CommonDataKinds.Phone.TYPE_OTHER : ContactsContract.CommonDataKinds.Email.TYPE_OTHER;
        return row(raw, kind).withValue(ContactsContract.Data.DATA1, value).withValue(ContactsContract.Data.DATA2, other).build();
    }

    private JSObject addPerson(JSObject a) throws Why, RemoteException, OperationApplicationException {
        ContentResolver to = getContext().getContentResolver();
        String name = a.getString("name", "");
        if (name.isEmpty()) throw new Why("failed");
        List<String> phones = texts(a, "phones");
        JSObject r = new JSObject();
        if (!a.optBoolean("anyway", false)) {
            JSArray there = alike(to, name, phones);
            if (there.length() > 0) {
                r.put("double", true);
                r.put("people", there);
                return r;
            }
        }
        ArrayList<ContentProviderOperation> all = new ArrayList<>();
        ContentProviderOperation.Builder in = ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI);
        String[] account = account(to);
        if (account != null) in.withValue(ContactsContract.RawContacts.ACCOUNT_NAME, account[0]).withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, account[1]);
        // (With nothing named, a row still needs a value to be made.)
        else in.withValue(ContactsContract.RawContacts.STARRED, 0);
        all.add(in.build());
        // (Android reads the first and last name out of the whole one.)
        all.add(row("", NAME).withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name).build());
        for (String p : phones) all.add(line("", PHONE, p));
        for (String e : texts(a, "emails")) all.add(line("", EMAIL, e));
        String company = a.getString("company", "");
        if (!company.isEmpty()) all.add(row("", COMPANY).withValue(ContactsContract.CommonDataKinds.Organization.COMPANY, company).build());
        ContentProviderResult[] made = to.applyBatch(ContactsContract.AUTHORITY, all);
        if (made.length == 0 || made[0].uri == null) throw new Why("failed");
        String[] want = { ContactsContract.RawContacts.CONTACT_ID };
        try (Cursor c = to.query(made[0].uri, want, null, null, null)) {
            JSObject now = c != null && c.moveToFirst() && !c.isNull(0) ? person(to, c.getString(0)) : null;
            if (now != null) r.put("id", now.getString("id"));
        }
        return r;
    }

    /** The parts a person is made of that may be written in, the one that gives the name first. A part is one account's. */
    private List<String> writable(ContentResolver from, String id) {
        String first = "";
        String[] name = { ContactsContract.Contacts.NAME_RAW_CONTACT_ID };
        try (Cursor c = from.query(ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, Long.parseLong(id)), name, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) first = c.getString(0);
        }
        List<String> l = new ArrayList<>();
        String which = ContactsContract.RawContacts.CONTACT_ID + "=? AND " + ContactsContract.RawContacts.DELETED + "=0 AND " + ContactsContract.RawContacts.RAW_CONTACT_IS_READ_ONLY + "=0";
        String[] want = { ContactsContract.RawContacts._ID };
        try (Cursor c = from.query(ContactsContract.RawContacts.CONTENT_URI, want, which, new String[] { id }, ContactsContract.RawContacts._ID + " ASC")) {
            while (c != null && c.moveToNext()) {
                if (first.equals(c.getString(0))) l.add(0, first);
                else l.add(c.getString(0));
            }
        }
        return l;
    }

    /** The rows of one kind a person has: { id, its part, value }. */
    private List<String[]> rows(ContentResolver from, String id, String kind) {
        List<String[]> l = new ArrayList<>();
        String[] want = { ContactsContract.Data._ID, ContactsContract.Data.RAW_CONTACT_ID, ContactsContract.Data.DATA1 };
        String which = ContactsContract.Data.CONTACT_ID + "=? AND " + ContactsContract.Data.MIMETYPE + "=?";
        try (Cursor c = from.query(DATA, want, which, new String[] { id, kind }, ContactsContract.Data._ID + " ASC")) {
            while (c != null && c.moveToNext()) l.add(new String[] { c.getString(0), c.getString(1), c.getString(2) == null ? "" : c.getString(2) });
        }
        return l;
    }

    private static Uri rowAt(String id) {
        return ContentUris.withAppendedId(DATA, Long.parseLong(id));
    }

    /** One number or address changed, taken off (`was` alone) or added (`now` alone). The others stay as they are. */
    private void swap(ArrayList<ContentProviderOperation> all, List<String[]> rows, List<String> parts, String kind, String now, String was) throws Why {
        if (now.isEmpty() && was.isEmpty()) return;
        boolean phone = PHONE.equals(kind);
        boolean there = false;
        int done = 0;
        for (String[] x : rows) {
            if (was.isEmpty()) {
                if (phone ? sameNumber(x[2], now) : x[2].trim().equalsIgnoreCase(now)) throw new Why("same");
                continue;
            }
            if (!(phone ? sameNumber(x[2], was) : x[2].trim().equalsIgnoreCase(was))) continue;
            there = true;
            if (!parts.contains(x[1])) continue;
            // (The same number may stand in two accounts: in each that may be written in.)
            if (now.isEmpty()) all.add(ContentProviderOperation.newDelete(rowAt(x[0])).withExpectedCount(1).build());
            else all.add(ContentProviderOperation.newUpdate(rowAt(x[0])).withValue(ContactsContract.Data.DATA1, now).withExpectedCount(1).build());
            done++;
        }
        if (was.isEmpty()) {
            all.add(line(parts.get(0), kind, now));
            return;
        }
        if (!there) throw new Why("changed");
        if (done == 0) throw new Why("fixed");
    }

    private JSObject changePerson(JSObject a) throws Why, RemoteException, OperationApplicationException {
        ContentResolver to = getContext().getContentResolver();
        String id = same(to, a);
        List<String> parts = writable(to, id);
        if (parts.isEmpty()) throw new Why("fixed");
        ArrayList<ContentProviderOperation> all = new ArrayList<>();
        String name = a.getString("name", "");
        if (!name.isEmpty()) {
            String at = "";
            for (String[] x : rows(to, id, NAME)) if (at.isEmpty() && x[1].equals(parts.get(0))) at = x[0];
            // (The whole name alone: Android reads its parts again.)
            ContentProviderOperation.Builder b = at.isEmpty() ? row(parts.get(0), NAME) : ContentProviderOperation.newUpdate(rowAt(at)).withExpectedCount(1);
            all.add(b.withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name).build());
        }
        if (a.has("company")) {
            String company = a.getString("company", "");
            String was = a.getString("company_was", "");
            int done = 0;
            for (String[] x : rows(to, id, COMPANY)) {
                if (!parts.contains(x[1]) || !same(x[2], was)) continue;
                // (Taken off: a job title beside it stays.)
                all.add(ContentProviderOperation.newUpdate(rowAt(x[0])).withValue(ContactsContract.CommonDataKinds.Organization.COMPANY, company.isEmpty() ? null : company).withExpectedCount(1).build());
                done++;
            }
            if (done == 0 && !was.isEmpty()) throw new Why("fixed");
            if (done == 0) all.add(row(parts.get(0), COMPANY).withValue(ContactsContract.CommonDataKinds.Organization.COMPANY, company).build());
        }
        swap(all, rows(to, id, PHONE), parts, PHONE, a.getString("phone", ""), a.getString("phone_was", ""));
        swap(all, rows(to, id, EMAIL), parts, EMAIL, a.getString("email", ""), a.getString("email_was", ""));
        if (all.isEmpty()) throw new Why("same");
        // (All of it or none of it.)
        to.applyBatch(ContactsContract.AUTHORITY, all);
        JSObject now = person(to, id);
        JSObject r = new JSObject();
        if (now != null) r.put("id", now.getString("id"));
        return r;
    }

    private JSObject deletePerson(JSObject a) throws Why {
        ContentResolver to = getContext().getContentResolver();
        String id = same(to, a);
        if (writable(to, id).isEmpty()) throw new Why("fixed");
        if (to.delete(ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI, Long.parseLong(id)), null, null) < 1) throw new Why("gone");
        return new JSObject();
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
