declare const process: {
  env?: Record<string, string | undefined>;
};

declare module 'expo' {
  export function registerRootComponent<P>(component: import('react').ComponentType<P>): void;
}

declare module 'react-native' {
  type ReactNode = import('react').ReactNode;
  type ComponentType<P = {}> = import('react').ComponentType<P>;

  export type StyleProp<T> = T | null | undefined | false | Array<StyleProp<T>>;

  export interface ViewStyle {
    [key: string]: unknown;
  }

  export interface TextStyle extends ViewStyle {
    color?: string;
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: string;
    letterSpacing?: number;
  }

  export interface ViewProps {
    children?: ReactNode;
    style?: StyleProp<ViewStyle>;
    pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  }

  export interface TextProps {
    children?: ReactNode;
    style?: StyleProp<TextStyle>;
    numberOfLines?: number;
  }

  export interface TextInputProps {
    value?: string;
    defaultValue?: string;
    placeholder?: string;
    placeholderTextColor?: string;
    onChangeText?: (text: string) => void;
    onFocus?: (e: unknown) => void;
    onBlur?: (e: unknown) => void;
    autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
    autoCorrect?: boolean;
    keyboardType?: string;
    maxLength?: number;
    style?: StyleProp<TextStyle>;
  }

  export interface PressableProps {
    children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
    onPress?: () => void;
    onLongPress?: () => void;
    delayLongPress?: number;
    disabled?: boolean;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    accessibilityState?: Record<string, unknown>;
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  }

  export interface ScrollViewProps extends ViewProps {
    horizontal?: boolean;
    nestedScrollEnabled?: boolean;
    showsHorizontalScrollIndicator?: boolean;
    showsVerticalScrollIndicator?: boolean;
    contentContainerStyle?: StyleProp<ViewStyle>;
    keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
  }

  export interface ModalProps {
    visible?: boolean;
    transparent?: boolean;
    animationType?: 'none' | 'slide' | 'fade';
    onRequestClose?: () => void;
    children?: ReactNode;
  }

  export interface KeyboardAvoidingViewProps extends ViewProps {
    behavior?: 'height' | 'position' | 'padding';
    keyboardVerticalOffset?: number;
    enabled?: boolean;
  }

  export interface SwitchProps {
    value?: boolean;
    onValueChange?: (value: boolean) => void;
    trackColor?: { false?: string; true?: string };
    thumbColor?: string;
    disabled?: boolean;
  }

  export const View: ComponentType<ViewProps>;
  export const KeyboardAvoidingView: ComponentType<KeyboardAvoidingViewProps>;
  export const Text: ComponentType<TextProps>;
  export const TextInput: ComponentType<TextInputProps>;
  export const Pressable: ComponentType<PressableProps>;
  export const ScrollView: ComponentType<ScrollViewProps>;
  export const Modal: ComponentType<ModalProps>;
  export const Switch: ComponentType<SwitchProps>;

  export const Platform: {
    OS: 'android' | 'ios' | 'web';
    select<T>(specifics: { android?: T; ios?: T; default?: T }): T | undefined;
  };

  export const PanResponder: {
    create(config: Record<string, (...args: any[]) => any>): {
      panHandlers: Record<string, unknown>;
    };
  };

  export const StyleSheet: {
    create<T extends Record<string, Record<string, unknown>>>(styles: T): T;
    absoluteFill: ViewStyle;
    absoluteFillObject: Record<string, unknown>;
    hairlineWidth: number;
  };
}

declare module 'expo-blur' {
  export interface BlurViewProps {
    intensity?: number;
    tint?: 'light' | 'dark' | 'default' | 'systemMaterialDark' | 'chromeMaterialDark';
    experimentalBlurMethod?: 'none' | 'dimezisBlurView';
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    children?: import('react').ReactNode;
  }
  export const BlurView: import('react').ComponentType<BlurViewProps>;
}

declare module 'expo-status-bar' {
  export const StatusBar: import('react').ComponentType<{
    style?: 'auto' | 'inverted' | 'light' | 'dark';
    translucent?: boolean;
    backgroundColor?: string;
  }>;
}

declare module 'expo-haptics' {
  export const ImpactFeedbackStyle: {
    Light: string;
    Medium: string;
    Heavy: string;
  };
  export const NotificationFeedbackType: {
    Success: string;
    Warning: string;
    Error: string;
  };
  export function impactAsync(style?: string): Promise<void>;
  export function notificationAsync(type?: string): Promise<void>;
  export function selectionAsync(): Promise<void>;
}

declare module 'expo-camera' {
  export function useCameraPermissions(): [
    { granted: boolean; canAskAgain?: boolean } | null,
    () => Promise<{ granted: boolean }>,
  ];
  export const CameraView: import('react').ComponentType<{
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    facing?: 'front' | 'back';
    barcodeScannerSettings?: { barcodeTypes: string[] };
    onBarcodeScanned?: (result: { type: string; data: string }) => void;
  }>;
}

declare module 'expo-location' {
  export const Accuracy: {
    Balanced: number;
    High: number;
    BestForNavigation: number;
  };
  export function requestForegroundPermissionsAsync(): Promise<{ status: string }>;
  export function requestBackgroundPermissionsAsync(): Promise<{ status: string }>;
  export function hasStartedLocationUpdatesAsync(taskName: string): Promise<boolean>;
  export function startLocationUpdatesAsync(
    taskName: string,
    options: Record<string, unknown>,
  ): Promise<void>;
  export function stopLocationUpdatesAsync(taskName: string): Promise<void>;
}

declare module 'expo-task-manager' {
  export function isTaskDefined(taskName: string): boolean;
  export function defineTask(
    taskName: string,
    executor: (body: { data: unknown; error: unknown }) => Promise<void> | void,
  ): void;
}

declare module 'expo-secure-store' {
  export function getItemAsync(key: string): Promise<string | null>;
  export function setItemAsync(key: string, value: string): Promise<void>;
  export function deleteItemAsync(key: string): Promise<void>;
}

declare module 'expo-sqlite' {
  export interface SQLiteDatabase {
    execSync(source: string): void;
    runSync(source: string, ...params: unknown[]): unknown;
    getAllSync<T>(source: string, ...params: unknown[]): T[];
    getFirstSync<T>(source: string, ...params: unknown[]): T | null;
  }
  export function openDatabaseSync(databaseName: string): SQLiteDatabase;
}

declare module 'react-native-webview' {
  export interface WebViewMessageEvent {
    nativeEvent: {
      data: string;
    };
  }
  export interface WebViewProps {
    source: { html: string; baseUrl?: string } | { uri: string };
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    originWhitelist?: string[];
    javaScriptEnabled?: boolean;
    domStorageEnabled?: boolean;
    mixedContentMode?: 'never' | 'always' | 'compatibility';
    androidLayerType?: 'none' | 'software' | 'hardware';
    overScrollMode?: 'always' | 'content' | 'never';
    bounces?: boolean;
    scrollEnabled?: boolean;
    onMessage?: (event: WebViewMessageEvent) => void;
    onError?: () => void;
    onHttpError?: () => void;
    injectedJavaScript?: string;
    ref?: import('react').Ref<{ injectJavaScript: (script: string) => void }>;
  }
  export const WebView: import('react').ComponentType<WebViewProps>;
}

declare module 'expo-speech' {
  export interface SpeechOptions {
    language?: string;
    pitch?: number;
    rate?: number;
    volume?: number;
    onDone?: () => void;
    onError?: (err: unknown) => void;
  }
  export function speak(text: string, options?: SpeechOptions): void;
  export function stop(): Promise<void>;
  export function isSpeakingAsync(): Promise<boolean>;
}

declare module 'react-native-maps' {
  export interface Region {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  }
  export interface LatLng {
    latitude: number;
    longitude: number;
  }
  const MapView: import('react').ComponentType<{
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    initialRegion?: Region;
    region?: Region;
    customMapStyle?: Array<Record<string, unknown>>;
    userInterfaceStyle?: 'dark' | 'light';
    showsCompass?: boolean;
    showsTraffic?: boolean;
    pitchEnabled?: boolean;
    children?: import('react').ReactNode;
  }>;
  export const Polyline: import('react').ComponentType<{
    coordinates: LatLng[];
    strokeColor?: string;
    strokeWidth?: number;
  }>;
  export const Marker: import('react').ComponentType<{
    coordinate: LatLng;
    title?: string;
    description?: string;
    anchor?: { x: number; y: number };
    children?: import('react').ReactNode;
  }>;
  export default MapView;
}

declare module 'react-native-safe-area-context' {
  export const SafeAreaProvider: import('react').ComponentType<{
    children?: import('react').ReactNode;
  }>;
  export const SafeAreaView: import('react').ComponentType<
    import('react-native').ViewProps & { edges?: Array<'top' | 'right' | 'bottom' | 'left'> }
  >;
  export function useSafeAreaInsets(): { top: number; right: number; bottom: number; left: number };
}

declare module 'react-native-svg' {
  const Svg: import('react').ComponentType<{
    width?: number | string;
    height?: number | string;
    viewBox?: string;
    preserveAspectRatio?: string;
    style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
    children?: import('react').ReactNode;
  }>;
  export const G: import('react').ComponentType<
    Record<string, unknown> & { children?: import('react').ReactNode }
  >;
  export const Path: import('react').ComponentType<Record<string, unknown>>;
  export const Rect: import('react').ComponentType<Record<string, unknown>>;
  export const Circle: import('react').ComponentType<Record<string, unknown>>;
  export const Ellipse: import('react').ComponentType<Record<string, unknown>>;
  export const Line: import('react').ComponentType<Record<string, unknown>>;
  export const Polygon: import('react').ComponentType<Record<string, unknown>>;
  export const Polyline: import('react').ComponentType<Record<string, unknown>>;
  export const Text: import('react').ComponentType<
    Record<string, unknown> & { children?: import('react').ReactNode }
  >;
  export const Defs: import('react').ComponentType<{ children?: import('react').ReactNode }>;
  export const LinearGradient: import('react').ComponentType<
    Record<string, unknown> & { children?: import('react').ReactNode }
  >;
  export const Stop: import('react').ComponentType<Record<string, unknown>>;
  export default Svg;
}

declare module '@expo-google-fonts/outfit' {
  export function useFonts(map: Record<string, unknown>): [boolean, Error | null];
  export const Outfit_700Bold: unknown;
  export const Outfit_800ExtraBold: unknown;
}

declare module '@expo-google-fonts/plus-jakarta-sans' {
  export const PlusJakartaSans_500Medium: unknown;
  export const PlusJakartaSans_600SemiBold: unknown;
  export const PlusJakartaSans_700Bold: unknown;
}

declare module '@expo-google-fonts/jetbrains-mono' {
  export const JetBrainsMono_600SemiBold: unknown;
  export const JetBrainsMono_700Bold: unknown;
}
