// iPhone side of the watch remote. apple-targets links _shared files into both
// the watch app and the iPhone app; this only compiles for iOS. It starts a
// WatchConnectivity session at launch and turns each watch message into the
// app's own bedside://do/<action> link, which the JS side handles like any
// deep link. Works while Bedside is open on the iPhone (that's when it holds
// the connection to the computer); messages that arrive otherwise are dropped.
#import <TargetConditionals.h>

#if TARGET_OS_IOS
#import <UIKit/UIKit.h>
#import <WatchConnectivity/WatchConnectivity.h>

@interface BedsideWatchRelay : NSObject <WCSessionDelegate>
@end

@implementation BedsideWatchRelay

static BedsideWatchRelay *sharedRelay;

+ (void)load {
  dispatch_async(dispatch_get_main_queue(), ^{
    if (![WCSession isSupported]) return;
    sharedRelay = [BedsideWatchRelay new];
    WCSession.defaultSession.delegate = sharedRelay;
    [WCSession.defaultSession activateSession];
  });
}

- (void)session:(WCSession *)session didReceiveMessage:(NSDictionary<NSString *, id> *)message {
  id action = message[@"action"];
  if (![action isKindOfClass:[NSString class]] || [action length] == 0 || [action length] > 32) return;
  NSCharacterSet *allowed = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyz0123456789_"];
  if ([action rangeOfCharacterFromSet:allowed.invertedSet].location != NSNotFound) return;
  NSURL *url = [NSURL URLWithString:[@"bedside://do/" stringByAppendingString:action]];
  dispatch_async(dispatch_get_main_queue(), ^{
    if (UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;
    [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
  });
}

- (void)session:(WCSession *)session
    activationDidCompleteWithState:(WCSessionActivationState)activationState
                             error:(NSError *)error {
}

- (void)sessionDidBecomeInactive:(WCSession *)session {
}

- (void)sessionDidDeactivate:(WCSession *)session {
  [session activateSession];
}

@end
#endif
