// App entry: the Android widget task handler has to be registered before the
// app itself (expo-router) starts, including when it runs headless.
import './src/widgets/register';
import 'expo-router/entry';
