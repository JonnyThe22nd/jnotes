package com.jonnythe22nd.jnotes;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.vision.digitalink.common.RecognitionCandidate;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions;
import com.google.mlkit.vision.digitalink.recognition.Ink;
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext;
import com.google.mlkit.vision.digitalink.recognition.WritingArea;

import org.json.JSONArray;

import java.util.HashMap;
import java.util.Map;

/**
 * Handschrifterkennung auf dem Gerät mit ML Kit Digital Ink Recognition.
 * Das Sprachmodell (ca. 20 MB) wird beim ersten Gebrauch einmalig geladen.
 *
 * JS: Capacitor.Plugins.Ink.status({lang}) / download({lang}) /
 *     recognize({lang, strokes: [[x, y, t, x, y, t, ...], ...], width, height, pre})
 */
@CapacitorPlugin(name = "Ink")
public class InkPlugin extends Plugin {

    private final Map<String, DigitalInkRecognitionModel> models = new HashMap<>();
    private final Map<String, DigitalInkRecognizer> recognizers = new HashMap<>();

    private DigitalInkRecognitionModel model(String lang) throws Exception {
        DigitalInkRecognitionModel m = models.get(lang);
        if (m != null) return m;
        DigitalInkRecognitionModelIdentifier id = DigitalInkRecognitionModelIdentifier.fromLanguageTag(lang);
        if (id == null && lang.contains("-")) {
            id = DigitalInkRecognitionModelIdentifier.fromLanguageTag(lang.substring(0, lang.indexOf('-')));
        }
        if (id == null) throw new IllegalArgumentException("Sprache wird nicht unterstützt: " + lang);
        m = DigitalInkRecognitionModel.builder(id).build();
        models.put(lang, m);
        return m;
    }

    private static String msg(Exception e) {
        return e == null || e.getMessage() == null ? "unbekannter Fehler" : e.getMessage();
    }

    @PluginMethod
    public void status(PluginCall call) {
        String lang = call.getString("lang", "de-DE");
        try {
            DigitalInkRecognitionModel m = model(lang);
            RemoteModelManager.getInstance().isModelDownloaded(m)
                .addOnSuccessListener(ok -> {
                    JSObject r = new JSObject();
                    r.put("available", true);
                    r.put("downloaded", Boolean.TRUE.equals(ok));
                    call.resolve(r);
                })
                .addOnFailureListener(e -> call.reject("status: " + msg(e)));
        } catch (Exception e) {
            call.reject(msg(e));
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        String lang = call.getString("lang", "de-DE");
        try {
            DigitalInkRecognitionModel m = model(lang);
            RemoteModelManager.getInstance()
                .download(m, new DownloadConditions.Builder().build())
                .addOnSuccessListener(v -> call.resolve())
                .addOnFailureListener(e -> call.reject("download: " + msg(e)));
        } catch (Exception e) {
            call.reject(msg(e));
        }
    }

    @PluginMethod
    public void recognize(PluginCall call) {
        final String lang = call.getString("lang", "de-DE");
        final JSArray strokes = call.getArray("strokes");
        final Float w = call.getFloat("width", 0f);
        final Float h = call.getFloat("height", 0f);
        final String pre = call.getString("pre", "");
        if (strokes == null || strokes.length() == 0) {
            call.reject("keine Striche");
            return;
        }
        try {
            Ink.Builder ib = Ink.builder();
            for (int i = 0; i < strokes.length(); i++) {
                JSONArray s = strokes.getJSONArray(i);
                Ink.Stroke.Builder sb = Ink.Stroke.builder();
                for (int j = 0; j + 2 < s.length(); j += 3) {
                    sb.addPoint(Ink.Point.create((float) s.getDouble(j), (float) s.getDouble(j + 1), s.getLong(j + 2)));
                }
                ib.addStroke(sb.build());
            }
            final Ink ink = ib.build();
            final DigitalInkRecognitionModel m = model(lang);
            final RemoteModelManager mm = RemoteModelManager.getInstance();
            mm.isModelDownloaded(m)
                .addOnSuccessListener(ok -> {
                    if (Boolean.TRUE.equals(ok)) {
                        run(call, lang, m, ink, w, h, pre);
                    } else {
                        mm.download(m, new DownloadConditions.Builder().build())
                            .addOnSuccessListener(v -> run(call, lang, m, ink, w, h, pre))
                            .addOnFailureListener(e -> call.reject("download: " + msg(e)));
                    }
                })
                .addOnFailureListener(e -> call.reject("status: " + msg(e)));
        } catch (Exception e) {
            call.reject(msg(e));
        }
    }

    private void run(PluginCall call, String lang, DigitalInkRecognitionModel m, Ink ink, Float w, Float h, String pre) {
        DigitalInkRecognizer rec = recognizers.get(lang);
        if (rec == null) {
            rec = DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(m).build());
            recognizers.put(lang, rec);
        }
        RecognitionContext.Builder cb = RecognitionContext.builder().setPreContext(pre == null ? "" : pre);
        if (w != null && h != null && w > 0 && h > 0) cb.setWritingArea(new WritingArea(w, h));
        rec.recognize(ink, cb.build())
            .addOnSuccessListener(result -> {
                JSArray out = new JSArray();
                for (RecognitionCandidate c : result.getCandidates()) out.put(c.getText());
                JSObject r = new JSObject();
                r.put("candidates", out);
                call.resolve(r);
            })
            .addOnFailureListener(e -> call.reject("recognize: " + msg(e)));
    }

    @Override
    protected void handleOnDestroy() {
        for (DigitalInkRecognizer r : recognizers.values()) {
            try { r.close(); } catch (Exception ignored) { }
        }
        recognizers.clear();
    }
}
