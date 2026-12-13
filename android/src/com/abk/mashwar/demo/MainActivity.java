package com.abk.mashwar.demo;

import android.app.Activity;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.os.Bundle;
import android.net.Uri;
import android.util.AtomicFile;
import android.widget.Toast;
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
    private static final int PICK_SAMPLE=719;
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
    private final static Object UPDATE_LOCK=new Object();
    private void checkContent(AtomicFile cache, String key, long onScreenVersion){
        if(key==null)return;
        Thread worker=new Thread(()->{
            try{
                synchronized(UPDATE_LOCK){
                    long current=onScreenVersion;
                    try(InputStream in=cache.openRead()){
                        current=Math.max(current,ContentPack.verify(ContentPack.readBounded(in,ContentPack.MAX_PACK),key,ContentPack.BASE_VERSION).version);
                    }catch(Exception ignored){}
                    byte[] bytes=ContentPack.download();
                    ContentPack.verify(bytes,key,current);
                    FileOutputStream file=cache.startWrite();
                    try{file.write(bytes);cache.finishWrite(file);}
                    catch(IOException err){cache.failWrite(file);throw err;}
                }
                runOnUiThread(()->{if(!isFinishing()&&!isDestroyed())Toast.makeText(this,"تحديث مشوار اتحمّل. هيشتغل لما تفتح التطبيق من جديد.",Toast.LENGTH_LONG).show();});
            }catch(Exception ignored){ /* No connectivity or verified new content: keep the last working pack. */ }
        },"abk-content-check");
        worker.start();
    }

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        AtomicFile cache=new AtomicFile(new File(getFilesDir(),"abk-content.pack"));
        String key=null;
        try(InputStream in=getAssets().open("ota.pub")){key=new String(ContentPack.readBounded(in,2048),StandardCharsets.US_ASCII).trim();}
        catch(IOException ignored){}
        ContentPack cached=null;
        if(key!=null)try{
            synchronized(UPDATE_LOCK){
                try(InputStream in=cache.openRead()){
                    cached=ContentPack.verify(ContentPack.readBounded(in,ContentPack.MAX_PACK),key,ContentPack.BASE_VERSION);
                }
            }
        }catch(Exception ignored){}
        final ContentPack sessionPack=cached;
        String[] settings=null;
        try(InputStream in=getAssets().open("connected.txt")){
            String[] values=new String(ContentPack.readBounded(in,256),StandardCharsets.US_ASCII).trim().split("\n");
            if(values.length==2&&values[0].matches("rider|driver|admin")&&values[1].matches("[a-z0-9-]+[.]onrender[.]com"))settings=values;
        }catch(IOException ignored){}
        final String role=settings==null?null:settings[0], apiHost=settings==null?null:settings[1];
        final String policy=apiHost==null?POLICY:POLICY.replace("connect-src 'self'","connect-src 'self' https://"+apiHost);
        WebView view = new WebView(this);
        WebSettings options = view.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setCacheMode(WebSettings.LOAD_NO_CACHE);
        options.setAllowContentAccess("driver".equals(role));
        options.setAllowFileAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setGeolocationEnabled(false);
        if("driver".equals(role))view.setWebChromeClient(new WebChromeClient(){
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
                    byte[] downloaded=sessionPack==null?null:sessionPack.assets.get(path.substring(1));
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
        setContentView(view);
        view.loadUrl(HOME);
        checkContent(cache,key,sessionPack==null?ContentPack.BASE_VERSION:sessionPack.version);
    }
}
