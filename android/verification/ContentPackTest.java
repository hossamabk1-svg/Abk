package com.abk.mashwar.demo;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
public final class ContentPackTest {
    public static void main(String[] a) throws Exception {
        byte[] pack=Files.readAllBytes(Paths.get(a[0]));
        String key=new String(Files.readAllBytes(Paths.get(a[1])),"US-ASCII").trim();
        ContentPack verified=ContentPack.verify(pack,key,ContentPack.BASE_VERSION);
        if(verified.version!=401||!verified.assets.containsKey("index.html"))throw new AssertionError();
        if(!new String(verified.assets.get("index.html"),"UTF-8").contains("data-release=\"401\""))throw new AssertionError("wrong content");
        byte[] bad=pack.clone();bad[20]^=1;
        reject(bad,key,ContentPack.BASE_VERSION);
        reject(pack,key,401);
        reject(Arrays.copyOf(pack,pack.length-5),key,ContentPack.BASE_VERSION);
        byte[] future=pack.clone();future[11]^=1;
        reject(future,key,ContentPack.BASE_VERSION);
        System.out.println("PASS: signed pack verified; tampered, truncated, replayed and unsigned-version changes rejected");
    }
    private static void reject(byte[] p,String k,long floor)throws Exception{
        try{ContentPack.verify(p,k,floor);}catch(java.io.IOException expected){return;}
        throw new AssertionError("unexpected accepted pack");
    }
}
