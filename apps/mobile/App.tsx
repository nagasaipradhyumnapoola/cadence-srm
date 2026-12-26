import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import * as Notifications from "expo-notifications";

const APP_URL = process.env.EXPO_PUBLIC_API_URL || "https://web-mrud.vercel.app";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** The web app in full screen. It brings its own navigation, so none is added here. */
const background = "#100F0E";
const cream = "#F7F1EA";
const sun = "#E9A98A";

export default function App() {
  const web = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
    if (Platform.OS !== "android") return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => back.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.fill, { backgroundColor: background }]} edges={["top", "left", "right"]}>
        <StatusBar style="light" />
        <WebView
          ref={web}
          source={{ uri: `${APP_URL}/today` }}
          style={{ backgroundColor: background }}
          onNavigationStateChange={(state) => {
            canGoBack.current = state.canGoBack;
          }}
          onShouldStartLoadWithRequest={(request) => {
            // Other sites open in the browser. Embedded viewers load inside the page as frames.
            if (request.url.startsWith(APP_URL) || request.isTopFrame === false || !/^https?:/.test(request.url)) return true;
            Linking.openURL(request.url).catch(() => {});
            return false;
          }}
          onError={() => setOffline(true)}
          startInLoadingState
          renderLoading={() => <ActivityIndicator style={StyleSheet.absoluteFill} color={sun} />}
          setSupportMultipleWindows={false}
          sharedCookiesEnabled
        />
        {offline && (
          <View style={[StyleSheet.absoluteFill, styles.offline, { backgroundColor: background }]}>
            <Text style={[styles.title, { color: cream }]}>Cadence did not load</Text>
            <Text style={{ color: cream }}>Check your internet connection.</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.button}
              onPress={() => {
                setOffline(false);
                web.current?.reload();
              }}
            >
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  offline: { alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  title: { fontSize: 18, fontWeight: "700" },
  button: { marginTop: 12, minHeight: 48, justifyContent: "center", borderRadius: 24, backgroundColor: sun, paddingHorizontal: 24 },
  buttonText: { color: background, fontWeight: "700" },
});
