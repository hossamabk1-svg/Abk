package com.abk.mashwar.demo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;

final class ContentPack {
    static final long BASE_VERSION = 402;
    static final int MAX_PACK = 2_000_000;
    static final String CHANNEL = "https://raw.githubusercontent.com/hossamabk1-svg/Abk/abk-mobile-updates/updates/mashwar-v1.bin";
    private static final int MAGIC = 0x41424b31, SIGNATURE_BYTES = 384, MAX_UNPACK = 5_000_000;
    static final Set<String> REQUIRED = new HashSet<>(Arrays.asList("index.html","ride.css","ride.js",
        "leaflet.js","leaflet.css","sql-wasm.js","sql-wasm.wasm","city-map.js","region-map.js","demo-core.js"));
    static final Set<String> OPTIONAL = new HashSet<>(Arrays.asList("osm-notice.txt","leaflet-license.txt","sql-js-license.txt"));
    final long version;
    final Map<String, byte[]> assets;
    private ContentPack(long v, Map<String,byte[]> a){version=v;assets=a;}

    static byte[] readBounded(InputStream in,int max) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream(); byte[] buffer=new byte[8192]; int n, total=0;
        while((n=in.read(buffer))!=-1){
            total+=n;if(total>max)throw new IOException("Oversized content");
            out.write(buffer,0,n);
        }
        return out.toByteArray();
    }
    static ContentPack verify(byte[] bytes, String verifier, long minimum) throws Exception {
        if(bytes.length>MAX_PACK||bytes.length<=12+SIGNATURE_BYTES)throw new IOException("Invalid content length");
        ByteBuffer b=ByteBuffer.wrap(bytes);
        if(b.getInt()!=MAGIC)throw new IOException("Incompatible content format");
        long version=b.getLong();
        if(version<=minimum)throw new IOException("Not a newer content version");
        PublicKey key=KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode(verifier)));
        int payload=bytes.length-SIGNATURE_BYTES;
        Signature sig=Signature.getInstance("SHA256withRSA");
        sig.initVerify(key);sig.update(bytes,0,payload);
        if(!sig.verify(bytes,payload,SIGNATURE_BYTES))throw new IOException("Invalid signature");
        Map<String,byte[]> out=new HashMap<>();int remaining=MAX_UNPACK;
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(bytes,12,payload-12))){
            ZipEntry item;
            while((item=zip.getNextEntry())!=null){
                String name=item.getName();
                if(item.isDirectory()||(!REQUIRED.contains(name)&&!OPTIONAL.contains(name))||out.containsKey(name))
                    throw new IOException("Unexpected content entry");
                byte[] data=readBounded(zip,remaining);remaining-=data.length;
                if(data.length==0)throw new IOException("Empty entry");
                out.put(name,data);zip.closeEntry();
            }
        }
        if(!out.keySet().containsAll(REQUIRED))throw new IOException("Incomplete content pack");
        return new ContentPack(version,out);
    }
    static byte[] download() throws IOException {
        HttpsURLConnection c=(HttpsURLConnection)new URL(CHANNEL).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(4500);c.setReadTimeout(4500);c.setUseCaches(false);
        c.setRequestProperty("Accept","application/octet-stream");
        c.setRequestProperty("Cache-Control","no-cache");
        try {
            if(c.getResponseCode()!=200||c.getContentLength()>MAX_PACK)throw new IOException("Content unavailable");
            try(InputStream in=c.getInputStream()){return readBounded(in,MAX_PACK);}
        } finally {c.disconnect();}
    }
}
