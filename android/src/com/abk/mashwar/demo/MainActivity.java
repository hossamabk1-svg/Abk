package com.abk.mashwar.demo;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.webkit.GeolocationPermissions;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.os.Bundle;
import android.os.SystemClock;
import android.net.Uri;
import android.util.AtomicFile;
import android.widget.Button;
import android.widget.LinearLayout;
import android.view.View;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final int PICK_SAMPLE=719, LOCATE_DRIVER=720;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private boolean locationGranted(){
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
            ||checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    private boolean isTrustedGeoOrigin(String origin){
        return ("https://"+HOST).equals(origin)||("https://"+HOST+"/").equals(origin);
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code!=LOCATE_DRIVER||geoCallback==null)return;
        geoCallback.invoke(geoOrigin,locationGranted()&&contentView!=null&&HOME.equals(contentView.getUrl()),false);
        geoCallback=null;geoOrigin=null;
    }
    private ValueCallback<Uri[]> picker;
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request!=PICK_SAMPLE||picker==null)return;
        ValueCallback<Uri[]> callback=picker;picker=null;
        Uri u=result==RESULT_OK&&data!=null?data.getData():null;
        callback.onReceiveValue(u!=null&&"content".equals(u.getScheme())?new Uri[]{u}:null);
    }
    @Override protected void onDestroy(){
        if(picker!=null){picker.onReceiveValue(null);picker=null;}
        if(geoCallback!=null){geoCallback.invoke(geoOrigin,false,false);geoCallback=null;geoOrigin=null;}
        super.onDestroy();
    }
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final String POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private static boolean local(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1 && url.getUserInfo() == null;
    }
    private static boolean allowedApi(Uri url, String host, String method) {
        return host!=null && "https".equals(url.getScheme()) && host.equals(url.getHost())
            && url.getPort()==-1 && url.getUserInfo()==null && url.getPath()!=null
            && url.getPath().startsWith("/api/pilot/") &&
            ("GET".equals(method)||"POST".equals(method)||"OPTIONS".equals(method));
    }
    private static final Object UPDATE_LOCK=new Object();
    private static final long CHECK_INTERVAL_MS=120_000L;
    private volatile ContentPack activePack;
    private ContentPack offeredPack;
    private AtomicFile contentCache;
    private String contentKey;
    private long lastCheck=-CHECK_INTERVAL_MS;
    private boolean checking;
    private Button applyUpdate;
    private WebView contentView;

    private long activeVersion(){
        ContentPack pack=activePack;
        return pack==null?ContentPack.BASE_VERSION:pack.version;
    }
    private ContentPack readCached() {
        synchronized(UPDATE_LOCK){
            try(InputStream in=contentCache.openRead()){
                return ContentPack.verify(ContentPack.readBounded(in,ContentPack.MAX_PACK),contentKey,ContentPack.BASE_VERSION);
            }catch(Exception ignored){return null;}
        }
    }
    @Override protected void onResume(){
        super.onResume();
        if(contentKey==null||checking)return;
        long now=SystemClock.elapsedRealtime();
        if(now-lastCheck<CHECK_INTERVAL_MS)return;
        checking=true;lastCheck=now;
        new Thread(()->{
            ContentPack ready=readCached();
            try{
                synchronized(UPDATE_LOCK){
                    long floor=Math.max(activeVersion(),ready==null?ContentPack.BASE_VERSION:ready.version);
                    byte[] bytes=ContentPack.download();
                    ContentPack candidate=ContentPack.verify(bytes,contentKey,floor);
                    FileOutputStream file=contentCache.startWrite();
                    try{file.write(bytes);contentCache.finishWrite(file);}
                    catch(IOException err){contentCache.failWrite(file);throw err;}
                    ready=candidate;
                }
            }catch(Exception ignored){ /* Keep the previous verified update offline or after any failed download. */ }
            final ContentPack downloaded=ready;
            runOnUiThread(()->{
                checking=false;
                if(!isFinishing()&&!isDestroyed()&&downloaded!=null&&downloaded.version>activeVersion()){
                    offeredPack=downloaded;
                    applyUpdate.setVisibility(View.VISIBLE);
                }
            });
        },"abk-content-check").start();
    }

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        contentCache=new AtomicFile(new File(getFilesDir(),"abk-content.pack"));
        try(InputStream in=getAssets().open("ota.pub")){
            contentKey=new String(ContentPack.readBounded(in,2048),StandardCharsets.US_ASCII).trim();
        }catch(IOException ignored){}
        if(contentKey!=null)activePack=readCached();
        String[] settings=null;
        try(InputStream in=getAssets().open("connected.txt")){
            String[] values=new String(ContentPack.readBounded(in,256),StandardCharsets.US_ASCII).trim().split("\n");
            if(values.length==2&&values[0].matches("rider|driver|admin")&&values[1].matches("[a-z0-9-]+[.]onrender[.]com"))settings=values;
        }catch(IOException ignored){}
        final String role=settings==null?null:settings[0], apiHost=settings==null?null:settings[1];
        final String policy=apiHost==null?POLICY:POLICY.replace("connect-src 'self'","connect-src 'self' https://"+apiHost);
        WebView view = new WebView(this);
        contentView=view;
        WebSettings options = view.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setCacheMode(WebSettings.LOAD_NO_CACHE);
        options.setAllowContentAccess("driver".equals(role));
        options.setAllowFileAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setGeolocationEnabled("driver".equals(role));
        if("driver".equals(role))view.setWebChromeClient(new WebChromeClient(){
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
                if(!isTrustedGeoOrigin(origin)||!HOME.equals(view.getUrl())||geoCallback!=null){callback.invoke(origin,false,false);return;}
                if(locationGranted()){callback.invoke(origin,true,false);return;}
                geoOrigin=origin;geoCallback=callback;
                requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION},LOCATE_DRIVER);
            }
            @Override public boolean onShowFileChooser(WebView web,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(!HOME.equals(web.getUrl()))return false;
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                pick.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png"});
                try{startActivityForResult(pick,PICK_SAMPLE);}
                catch(ActivityNotFoundException e){picker=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest req) {
                return !HOME.equals(req.getUrl().toString()) || !req.isForMainFrame();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest req) {
                Uri url = req.getUrl();
                if(!req.isForMainFrame()&&allowedApi(url,apiHost,req.getMethod()))return null;
                String path = url.getPath();
                if (!local(url) || !"GET".equals(req.getMethod()) || path == null || !path.matches("/[a-z0-9._-]+")) return missing();
                String mime = path.endsWith(".html") ? "text/html" :
                    path.endsWith(".js") ? "application/javascript" :
                    path.endsWith(".css") ? "text/css" :
                    path.endsWith(".wasm") ? "application/wasm" : "text/plain";
                Map<String,String> headers = new HashMap<>();
                headers.put("X-Content-Type-Options", "nosniff");
                headers.put("Cache-Control", "no-store");
                headers.put("Content-Security-Policy", policy);
                try {
                    if("/app-config.js".equals(path)&&role!=null){
                        String config="window.ABK_APP={role:'"+role+"',origin:'https://"+apiHost+"'};";
                        return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,new ByteArrayInputStream(config.getBytes(StandardCharsets.UTF_8)));
                    }
                    ContentPack pack=activePack;
                    byte[] downloaded=pack==null?null:pack.assets.get(path.substring(1));
                    InputStream input=downloaded==null?getAssets().open("web"+path):new ByteArrayInputStream(downloaded);
                    if(role!=null&&"/index.html".equals(path)){
                        String html;
                        try(InputStream original=input){html=new String(ContentPack.readBounded(original,250000),StandardCharsets.UTF_8);}
                        html=html.replace("</head>","<script src=\"/app-config.js\"></script></head>");
                        input=new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8));
                    }
                    return new WebResourceResponse(mime,path.endsWith(".wasm")?null:"UTF-8",200,"OK",headers,input);
                } catch (IOException e) {
                    return missing();
                }
            }
        });
        LinearLayout layout=new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        applyUpdate=new Button(this);
        applyUpdate.setText("تحديث مشوار جاهز · تطبيق الآن");
        applyUpdate.setVisibility(View.GONE);
        applyUpdate.setOnClickListener(button->{
            if(offeredPack==null||offeredPack.version<=activeVersion())return;
            new android.app.AlertDialog.Builder(this)
                .setMessage("التحديث هيعيد فتح الشاشة. لو بتسجّل بيانات أو بترفع صور، كمّل الأول.")
                .setNegativeButton("بعد كده",null)
                .setPositiveButton("طبّق التحديث",(dialog,which)->{
                    if(offeredPack==null||offeredPack.version<=activeVersion())return;
                    contentView.stopLoading();
                    activePack=offeredPack;
                    offeredPack=null;
                    applyUpdate.setVisibility(View.GONE);
                    contentView.reload();
                }).show();
        });
        layout.addView(applyUpdate,new LinearLayout.LayoutParams(-1,-2));
        layout.addView(view,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(layout);
        view.loadUrl(HOME);
    }
}
