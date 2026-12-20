import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/authStore';

export default function Index() {
  const { isInitialized, activeStoreId } = useAuthStore();

  if (!isInitialized) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
        <ActivityIndicator size="large" color="#FF4D00" />
      </View>
    );
  }

  return activeStoreId ? <Redirect href="/(tabs)/dashboard" /> : <Redirect href="/login" />;
}
