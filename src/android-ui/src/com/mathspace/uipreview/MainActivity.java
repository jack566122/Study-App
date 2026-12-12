package com.mathspace.uipreview;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.graphics.Color;
import java.net.*;
import java.io.*;
import java.util.concurrent.*;

/** Offline UI preview: packaged web assets, no native math features or JS bridge. */
public class MainActivity extends Activity {
 private WebView web;
 private ServerSocket server;
 private final ExecutorService requests = Executors.newFixedThreadPool(4);
 private volatile boolean running = true;
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  getWindow().setStatusBarColor(Color.TRANSPARENT);
  getWindow().setNavigationBarColor(Color.TRANSPARENT);
  immersive();
  if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
   WebView.setWebContentsDebuggingEnabled(true);
  }
  web = new WebView(this);
  web.setBackgroundColor(Color.rgb(247,249,252));
  web.getSettings().setJavaScriptEnabled(true);
  web.getSettings().setDomStorageEnabled(true);
  web.getSettings().setAllowFileAccess(false);
  web.getSettings().setAllowContentAccess(false);
  web.getSettings().setSupportMultipleWindows(false);
  web.setWebViewClient(new WebViewClient() {
   @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
    return !"127.0.0.1".equals(request.getUrl().getHost());
   }
  });
  setContentView(web);
  try {
   server = new ServerSocket(18743, 16, InetAddress.getByName("127.0.0.1"));
   new Thread(() -> { while(running) try { final Socket socket=server.accept();requests.execute(() -> serve(socket)); } catch(IOException e) { if(running) running=false; } }, "MathSpace-assets").start();
   web.loadUrl("http://127.0.0.1:"+server.getLocalPort()+"/?preview=1");
  } catch(IOException e) {
   web.loadData("<meta charset='utf-8'><p>界面资源加载失败，请重新打开应用。</p>","text/html","UTF-8");
  }
 }
 private void serve(Socket socket) {
  try(Socket client=socket) {
   client.setSoTimeout(5000);
   BufferedReader input=new BufferedReader(new InputStreamReader(client.getInputStream(),"UTF-8"));
   String first=input.readLine();if(first==null)return;
   String[] parts=first.split(" ");if(parts.length<2)return;
   String path=URI.create(parts[1]).getPath();
   if(path.equals("/"))path="/index.html";
   if(path.contains("..")||!path.startsWith("/"))return;
   String line;int headers=0;while((line=input.readLine())!=null&&!line.isEmpty()&&++headers<100){}
   byte[] data;String status="200 OK";
   try(InputStream asset=getAssets().open(path.substring(1));ByteArrayOutputStream buffer=new ByteArrayOutputStream()) {
    byte[] chunk=new byte[16384];int count;while((count=asset.read(chunk))!=-1)buffer.write(chunk,0,count);data=buffer.toByteArray();
   }catch(IOException e){data="Not found".getBytes("UTF-8");status="404 Not Found";}
   String mime=path.endsWith(".html")?"text/html; charset=utf-8":path.endsWith(".js")?"text/javascript; charset=utf-8":path.endsWith(".css")?"text/css; charset=utf-8":path.endsWith(".woff2")?"font/woff2":path.endsWith(".woff")?"font/woff":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".json")?"application/json":"application/octet-stream";
   OutputStream out=client.getOutputStream();out.write(("HTTP/1.1 "+status+"\r\nContent-Type: "+mime+"\r\nContent-Length: "+data.length+"\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
   if(!parts[0].equals("HEAD"))out.write(data);out.flush();
  }catch(Exception ignored){}
 }
 private void immersive() {
  getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
  if(android.os.Build.VERSION.SDK_INT>=30) {
   getWindow().setDecorFitsSystemWindows(false);
   WindowInsetsController control=getWindow().getInsetsController();
   if(control!=null){control.hide(WindowInsets.Type.systemBars());control.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);}
  }
 }
 @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);if(focus)immersive();}
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onDestroy(){running=false;try{if(server!=null)server.close();}catch(IOException ignored){}requests.shutdownNow();if(web!=null)web.destroy();super.onDestroy();}
}
