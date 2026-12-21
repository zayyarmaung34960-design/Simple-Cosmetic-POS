import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');

if (!fs.existsSync(androidDir)) {
  console.error('Android folder not found. Run npx cap add android first.');
  process.exit(1);
}

// 1. Read Web Client ID (client_type: 3) from root google-services.json
//    IMPORTANT: Never copy google-services.json into android/app/ to prevent FirebaseInitProvider crash on Android 15/16.
let webClientId = '';
const gsSrc = path.join(rootDir, 'google-services.json');
if (fs.existsSync(gsSrc)) {
  const gsJson = JSON.parse(fs.readFileSync(gsSrc, 'utf8'));
  for (const client of gsJson.client || []) {
    const list1 = client.oauth_client || [];
    const list2 = client.services?.appinvite_service?.other_platform_oauth_client || [];
    const found = [...list1, ...list2].find((o) => Number(o.client_type) === 3 && o.client_id);
    if (found) {
      webClientId = found.client_id;
      break;
    }
  }
}

if (!webClientId) {
  console.warn('WARNING: Web Client ID (client_type: 3) not found in root google-services.json. Upload google-services.json to repo root for Google Sign-In.');
} else {
  console.log('Extracted Web Client ID cleanly.');
}

// 2. Write default_web_client_id into strings.xml
const stringsPath = path.join(appDir, 'src', 'main', 'res', 'values', 'strings.xml');
if (fs.existsSync(stringsPath) && webClientId) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf8');
  if (stringsXml.includes('default_web_client_id')) {
    stringsXml = stringsXml.replace(
      /<string name="default_web_client_id">[^<]*<\/string>/,
      `<string name="default_web_client_id">${webClientId}</string>`
    );
  } else {
    stringsXml = stringsXml.replace(
      '</resources>',
      `    <string name="default_web_client_id">${webClientId}</string>\n</resources>`
    );
  }
  fs.writeFileSync(stringsPath, stringsXml);
  console.log('Updated strings.xml with default_web_client_id');
}

// 3. Add lightweight official Google Play Services Auth dependency
const appGradlePath = path.join(appDir, 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!gradle.includes('play-services-auth')) {
    gradle = gradle.replace(
      'dependencies {',
      "dependencies {\n    implementation 'com.google.android.gms:play-services-auth:21.2.0'"
    );
    fs.writeFileSync(appGradlePath, gradle);
    console.log('Added play-services-auth:21.2.0 to android/app/build.gradle');
  }
}

// 4. Custom App Icon Auto-Patch (uses public/icon.png if uploaded)
const customIconSrc = path.join(rootDir, 'public', 'icon.png');
if (fs.existsSync(customIconSrc)) {
  const resDir = path.join(appDir, 'src', 'main', 'res');
  const mipmapDirs = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const dirName of mipmapDirs) {
    const targetDir = path.join(resDir, dirName);
    if (fs.existsSync(targetDir)) {
      fs.copyFileSync(customIconSrc, path.join(targetDir, 'ic_launcher.png'));
      fs.copyFileSync(customIconSrc, path.join(targetDir, 'ic_launcher_round.png'));
      fs.copyFileSync(customIconSrc, path.join(targetDir, 'ic_launcher_foreground.png'));
    }
  }
  console.log('Patched custom brand icon from public/icon.png into Android mipmap folders');
}

// 5. Generate Main-UI-Thread-safe NativeGoogleAuth plugin & MainActivity.java
const javaDir = path.join(appDir, 'src', 'main', 'java', 'com', 'simplecosmetics', 'pos');
fs.mkdirSync(javaDir, { recursive: true });

const googleAuthPluginJava = [
  'package com.simplecosmetics.pos;',
  '',
  'import android.app.Activity;',
  'import android.content.Intent;',
  'import androidx.activity.result.ActivityResult;',
  'import com.getcapacitor.JSObject;',
  'import com.getcapacitor.Plugin;',
  'import com.getcapacitor.PluginCall;',
  'import com.getcapacitor.PluginMethod;',
  'import com.getcapacitor.annotation.ActivityCallback;',
  'import com.getcapacitor.annotation.CapacitorPlugin;',
  'import com.google.android.gms.auth.api.signin.GoogleSignIn;',
  'import com.google.android.gms.auth.api.signin.GoogleSignInAccount;',
  'import com.google.android.gms.auth.api.signin.GoogleSignInClient;',
  'import com.google.android.gms.auth.api.signin.GoogleSignInOptions;',
  'import com.google.android.gms.common.api.ApiException;',
  'import com.google.android.gms.tasks.Task;',
  '',
  '@CapacitorPlugin(name = "NativeGoogleAuth")',
  'public class GoogleAuthPlugin extends Plugin {',
  '',
  '    private GoogleSignInClient buildClient(Activity activity, String webClientId) {',
  '        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)',
  '            .requestIdToken(webClientId)',
  '            .requestEmail()',
  '            .build();',
  '        return GoogleSignIn.getClient(activity, gso);',
  '    }',
  '',
  '    private String resolveWebClientId(PluginCall call) {',
  '        String fromCall = call.getString("serverClientId", "");',
  '        if (fromCall != null && !fromCall.isEmpty()) {',
  '            return fromCall;',
  '        }',
  '        int resId = getContext().getResources().getIdentifier(',
  '            "default_web_client_id",',
  '            "string",',
  '            getContext().getPackageName()',
  '        );',
  '        if (resId != 0) {',
  '            return getContext().getString(resId);',
  '        }',
  '        return "";',
  '    }',
  '',
  '    @PluginMethod',
  '    public void signIn(PluginCall call) {',
  '        Activity activity = getActivity();',
  '        if (activity == null) {',
  '            call.reject("Activity unavailable", "NO_ACTIVITY");',
  '            return;',
  '        }',
  '        String webClientId = resolveWebClientId(call);',
  '        if (webClientId == null || webClientId.isEmpty()) {',
  '            call.reject("Web Client ID မတွေ့ပါ။ google-services.json ကို စစ်ဆေးပါ။", "NO_CLIENT_ID");',
  '            return;',
  '        }',
  '        activity.runOnUiThread(() -> {',
  '            try {',
  '                GoogleSignInClient client = buildClient(activity, webClientId);',
  '                client.signOut().addOnCompleteListener(task -> {',
  '                    activity.runOnUiThread(() -> {',
  '                        try {',
  '                            Intent signInIntent = client.getSignInIntent();',
  '                            startActivityForResult(call, signInIntent, "handleSignInResult");',
  '                        } catch (Exception ex) {',
  '                            call.reject("Google Sign-In ဖွင့်မရပါ: " + ex.getMessage(), "LAUNCH_ERR");',
  '                        }',
  '                    });',
  '                });',
  '            } catch (Exception e) {',
  '                call.reject("Google Sign-In Error: " + e.getMessage(), "INIT_ERR");',
  '            }',
  '        });',
  '    }',
  '',
  '    @ActivityCallback',
  '    public void handleSignInResult(PluginCall call, ActivityResult result) {',
  '        if (call == null) return;',
  '        Intent data = result.getData();',
  '        if (data == null) {',
  '            call.reject("Google ဝင်ရောက်ခြင်းကို ပိတ်လိုက်ပါသည်။", "CANCELLED");',
  '            return;',
  '        }',
  '        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);',
  '        try {',
  '            GoogleSignInAccount account = task.getResult(ApiException.class);',
  '            String idToken = account.getIdToken();',
  '            if (idToken == null || idToken.isEmpty()) {',
  '                call.reject("Google ID Token မရရှိပါ။ SHA-1 ကို Firebase Console ထဲ ထည့်ပေးပါ။", "NO_TOKEN");',
  '                return;',
  '            }',
  '            JSObject ret = new JSObject();',
  '            ret.put("idToken", idToken);',
  '            ret.put("email", account.getEmail());',
  '            ret.put("displayName", account.getDisplayName());',
  '            call.resolve(ret);',
  '        } catch (ApiException e) {',
  '            int code = e.getStatusCode();',
  '            if (code == 12501) {',
  '                call.reject("Google ဝင်ရောက်ခြင်းကို ပိတ်လိုက်ပါသည်။", "12501");',
  '            } else if (code == 10) {',
  '                call.reject("SHA-1 Fingerprint မကိုက်ညီပါ (Code 10)။ Release မှ SHA-1 ကို Firebase Console ထဲ ထည့်ပေးပါ။", "10");',
  '            } else if (code == 7) {',
  '                call.reject("အင်တာနက်လိုင်း မကောင်းပါ (Code 7)။ Wi-Fi/VPN စစ်ဆေးပါ။", "7");',
  '            } else {',
  '                call.reject("Google Sign-In Error (Code " + code + "): " + e.getMessage(), String.valueOf(code));',
  '            }',
  '        } catch (Exception e) {',
  '            call.reject("Google Sign-In Error: " + e.getMessage(), "UNKNOWN");',
  '        }',
  '    }',
  '',
  '    @PluginMethod',
  '    public void signOut(PluginCall call) {',
  '        Activity activity = getActivity();',
  '        if (activity == null) {',
  '            call.resolve();',
  '            return;',
  '        }',
  '        String webClientId = resolveWebClientId(call);',
  '        activity.runOnUiThread(() -> {',
  '            try {',
  '                if (webClientId != null && !webClientId.isEmpty()) {',
  '                    buildClient(activity, webClientId).signOut().addOnCompleteListener(task -> call.resolve());',
  '                } else {',
  '                    call.resolve();',
  '                }',
  '            } catch (Exception e) {',
  '                call.resolve();',
  '            }',
  '        });',
  '    }',
  '}',
].join('\n');

fs.writeFileSync(path.join(javaDir, 'GoogleAuthPlugin.java'), googleAuthPluginJava);

const mainActivityJava = [
  'package com.simplecosmetics.pos;',
  '',
  'import android.os.Bundle;',
  'import com.getcapacitor.BridgeActivity;',
  '',
  'public class MainActivity extends BridgeActivity {',
  '    @Override',
  '    public void onCreate(Bundle savedInstanceState) {',
  '        registerPlugin(GoogleAuthPlugin.class);',
  '        super.onCreate(savedInstanceState);',
  '    }',
  '}',
].join('\n');

fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), mainActivityJava);
console.log('Generated Main-UI-Thread-safe GoogleAuthPlugin.java and MainActivity.java');

// 6. Patch AndroidManifest.xml: adjustResize keyboard fix + Camera, Bluetooth, USB & Notifications
const manifestPath = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (!manifest.includes('android:windowSoftInputMode')) {
    manifest = manifest.replace(
      /<activity([^>]*android:name="[^"]*MainActivity"[^>]*)>/,
      '<activity$1 android:windowSoftInputMode="adjustResize">'
    );
  } else {
    manifest = manifest.replace(
      /android:windowSoftInputMode="[^"]*"/,
      'android:windowSoftInputMode="adjustResize"'
    );
  }

  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30" />',
  ];

  for (const perm of permissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !manifest.includes(nameMatch[1])) {
      manifest = manifest.replace('</manifest>', `    ${perm}\n</manifest>`);
    }
  }

  fs.writeFileSync(manifestPath, manifest);
  console.log('Patched AndroidManifest.xml cleanly');
}
