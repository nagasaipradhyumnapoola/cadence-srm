import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import * as Notifications from "expo-notifications";

const API_BASE = process.env.EXPO_PUBLIC_API_URL || "https://cadence-srm.vercel.app";

const TABS = [
  { id: "scheduling", label: "Schedule", path: "/scheduling" },
  { id: "meetings", label: "Meetings", path: "/meetings" },
  { id: "contacts", label: "Contacts", path: "/contacts" },
  { id: "discover", label: "Discover", path: "/discover" },
  { id: "assistant", label: "Assistant", path: "/assistant" },
] as const;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function App() {
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]["id"]>("scheduling");
  const [loading, setLoading] = useState(true);
  const [pipMood, setPipMood] = useState<{ dayOrder: number | null; headline: string }>({
    dayOrder: null,
    headline: "Pip ready",
  });
  const floatAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -6, duration: 1400, useNativeDriver: true }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ])
    ).start();

    Notifications.requestPermissionsAsync().catch(() => {});

    const syncPip = () => {
      fetch(`${API_BASE}/api/v1/pet/status`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setPipMood({ dayOrder: d.dayOrder ?? null, headline: d.headline || "Pip ready" });
        })
        .catch(() => {});
    };
    syncPip();
    const iv = setInterval(syncPip, 60000);
    return () => clearInterval(iv);
  }, [floatAnim]);

  const currentUrl = `${API_BASE}${TABS.find((t) => t.id === activeTab)?.path || "/scheduling"}`;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.webviewWrap}>
        <WebView
          source={{ uri: currentUrl }}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          pullToRefreshEnabled
        />
        {loading && (
          <View style={styles.loader}>
            <ActivityIndicator size="small" color="#0D9488" />
          </View>
        )}

        {/* Floating Animated Pip Companion Bubble */}
        <Animated.View style={[styles.pipFloat, { transform: [{ translateY: floatAnim }] }]}>
          <Pressable
            accessibilityLabel="Open Pip AI Assistant"
            onPress={() => setActiveTab("assistant")}
            style={styles.pipButton}
          >
            <View style={styles.pipDot} />
            <Text style={styles.pipText}>
              {pipMood.dayOrder ? `DO ${pipMood.dayOrder}` : "Pip"}
            </Text>
          </Pressable>
        </Animated.View>
      </View>

      {/* Native 5-Tab Bottom Bar */}
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setActiveTab(t.id)}
              style={[styles.tabItem, active && styles.tabActive]}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FAFAF7" },
  webviewWrap: { flex: 1, position: "relative" },
  loader: { position: "absolute", top: 12, right: 12, backgroundColor: "#fff", borderRadius: 99, padding: 8, elevation: 4 },
  pipFloat: { position: "absolute", right: 14, bottom: 16 },
  pipButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0D9488",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 99,
    elevation: 6,
    borderWidth: 2,
    borderColor: "#CCFBF1",
  },
  pipDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#EA580C" },
  pipText: { color: "#FFFFFF", fontWeight: "800", fontSize: 12 },
  tabBar: {
    height: 62,
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#E5E3D8",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "space-around",
  },
  tabItem: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12 },
  tabActive: { backgroundColor: "#CCFBF1" },
  tabLabel: { fontSize: 11, fontWeight: "600", color: "#556066" },
  tabLabelActive: { color: "#0D9488", fontWeight: "800" },
});
