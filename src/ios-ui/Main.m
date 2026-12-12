typedef unsigned long Size;
typedef struct {double x,y,w,h;} Rect;
@interface NSObject
+ (id)alloc;
+ (id)new;
- (id)init;
@end
@interface NSString:NSObject
+ (id)stringWithFormat:(NSString*)format,...;
- (const char*)UTF8String;
@end
@interface NSBundle:NSObject
+ (NSBundle*)mainBundle;
- (NSString*)resourcePath;
@end
@interface NSURL:NSObject
+ (id)URLWithString:(NSString*)text;
@end
@interface NSURLRequest:NSObject
+ (id)requestWithURL:(NSURL*)url;
@end
@interface UIResponder:NSObject @end
@interface UIView:UIResponder
@property Size autoresizingMask;
@property(readonly) Rect bounds;
- (id)initWithFrame:(Rect)frame;
- (void)addSubview:(UIView*)view;
@end
@interface UIScreen:NSObject
+ (UIScreen*)mainScreen;
@property(readonly) Rect bounds;
@end
@interface UIViewController:UIResponder
@property(retain) UIView *view;
- (void)presentViewController:(id)controller animated:(_Bool)animated completion:(void(^)(void))completion;
@end
@interface UIWindow:UIView
@property(retain) UIViewController *rootViewController;
- (void)makeKeyAndVisible;
@end
@interface UIAlertController:UIViewController
+ (id)alertControllerWithTitle:(id)title message:(id)message preferredStyle:(long)style;
- (void)addAction:(id)action;
@end
@interface UIAlertAction:NSObject
+ (id)actionWithTitle:(id)title style:(long)style handler:(void(^)(id))handler;
@end
@interface WKWebViewConfiguration:NSObject @end
@interface WKWebView:UIView
- (id)initWithFrame:(Rect)frame configuration:(WKWebViewConfiguration*)cfg;
- (id)loadRequest:(NSURLRequest*)req;
- (void)setUIDelegate:(id)delegate;
@end
extern int UIApplicationMain(int,char**,NSString*,NSString*);
extern int socket(int,int,int), bind(int,const void*,unsigned),listen(int,int),accept(int,void*,void*),close(int),setsockopt(int,int,int,const void*,unsigned);
extern long send(int,const void*,Size,int),recv(int,void*,Size,int);
extern int snprintf(char*,Size,const char*,...),strcmp(const char*,const char*);
extern void *fopen(const char*,const char*);
extern int fclose(void*);
extern Size fread(void*,Size,Size,void*);
extern void *dispatch_get_global_queue(long,Size);
extern void dispatch_async(void*,void(^)(void));
static char root[4096];
static const struct {const char *url,*type; Size size;} files[]={
#include "assets.inc"
};
static int writeAll(int fd,const char *bytes,Size len) {
  while(len) {
    long sent=send(fd,bytes,len,0);
    if(sent<=0)return 0;
    bytes+=sent;len-=sent;
  }
  return 1;
}
static void serve(int fd) {
  int yes=1;
  long timeout[]={4,0};
  setsockopt(fd,0xffff,0x1022,&yes,sizeof(yes));
  setsockopt(fd,0xffff,0x1006,timeout,sizeof(timeout));
  setsockopt(fd,0xffff,0x1005,timeout,sizeof(timeout));
  char buf[16384],path[4608];
  Size n=0;
  while(n<sizeof(buf)-1) {
    long got=recv(fd,buf+n,sizeof(buf)-n-1,0);
    if(got<=0)return;
    n+=got;buf[n]=0;
    if(__builtin_strstr(buf,"\r\n\r\n"))break;
  }
  if(__builtin_strncmp(buf,"GET ",4))return;
  char *url=buf+4;
  char *end=__builtin_strpbrk(url," ?");
  if(!end)return;
  *end=0;
  if(!strcmp(url,"/"))url="/index.html";
  for(Size i=0;i<sizeof(files)/sizeof(files[0]);i++){
    if(strcmp(url,files[i].url))continue;
    snprintf(path,sizeof(path),"%s/web%s",root,url);
    void *file=fopen(path,"rb");
    if(!file)break;
    int length=snprintf(buf,sizeof(buf),"HTTP/1.1 200 OK\r\nContent-Type: %s\r\nContent-Length: %lu\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",files[i].type,files[i].size);
    if(writeAll(fd,buf,length))while((n=fread(buf,1,sizeof(buf),file)) && writeAll(fd,buf,n)){}
    fclose(file);
    return;
  }
  const char msg[]="HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
  writeAll(fd,msg,sizeof(msg)-1);
}
static int startServer(void) {
  snprintf(root,sizeof(root),"%s",[[[NSBundle mainBundle] resourcePath] UTF8String]);
  for(unsigned port=18743;port<18753;port++) {
    unsigned char address[16]={16,2,port>>8,port&255,127,0,0,1};
    int fd=socket(2,1,0),yes=1;
    if(fd<0)continue;
    setsockopt(fd,0xffff,4,&yes,sizeof(yes));
    if(bind(fd,address,16)||listen(fd,32)){close(fd);continue;}
    dispatch_async(dispatch_get_global_queue(0,0),^{
      for(;;){
        int client=accept(fd,0,0);
        if(client<0)break;
        dispatch_async(dispatch_get_global_queue(0,0),^{serve(client);close(client);});
      }
      close(fd);
    });
    return port;
  }
  return 0;
}
@interface AppDelegate:UIResponder
@property(retain) UIWindow *window;
@end
@implementation AppDelegate
- (_Bool)application:(id)app didFinishLaunchingWithOptions:(id)options {
  self.window=[[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
  UIViewController *controller=[UIViewController new];
  self.window.rootViewController=controller;
  WKWebView *web=[[WKWebView alloc] initWithFrame:controller.view.bounds configuration:[WKWebViewConfiguration new]];
  web.autoresizingMask=18;
  [web setUIDelegate:self];
  [controller.view addSubview:web];
  [self.window makeKeyAndVisible];
  int port=startServer();
  if(!port)return 0;
  NSString *url=[NSString stringWithFormat:@"http://127.0.0.1:%d/?preview=1",port];
  [web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]]];
  return 1;
}
- (void)webView:(id)web runJavaScriptConfirmPanelWithMessage:(NSString*)msg initiatedByFrame:(id)frame completionHandler:(void(^)(_Bool))done {
  UIAlertController *alert=[UIAlertController alertControllerWithTitle:@"慧学" message:msg preferredStyle:1];
  [alert addAction:[UIAlertAction actionWithTitle:@"取消" style:1 handler:^(id action){done(0);}]];
  [alert addAction:[UIAlertAction actionWithTitle:@"确定" style:0 handler:^(id action){done(1);}]];
  [self.window.rootViewController presentViewController:alert animated:1 completion:0];
}
@end
int main(int argc,char **argv) {
  @autoreleasepool {return UIApplicationMain(argc,argv,0,@"AppDelegate");}
}
