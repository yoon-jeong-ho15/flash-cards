import React, { createContext, useContext, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store, useStore } from '../../platform/runtime';
import { radius, useUI } from '../theme';
import { Button } from './Button';

const ImageContext = createContext<(url: string) => void>(() => {});
export const useImage = () => useContext(ImageContext);
export function ImageProvider({ children }: { children: React.ReactNode }) {
  const { s } = useUI();
  useStore();
  const [url, setURL] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  return (
    <ImageContext.Provider
      value={(value) => {
        if (/^(https:\/\/|data:image\/)/i.test(value)) {
          setURL(value);
          setZoom(1);
        }
      }}
    >
      {children}
      {url && (
        <Modal animationType="fade" onRequestClose={() => setURL(null)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: "#09090B" }}>
            <View style={[s.row, { padding: 16, justifyContent: "flex-end" }]}>
              <Button
                title="축소"
                icon="zoomOut"
                disabled={zoom <= 1}
                tone="secondary"
                onPress={() => setZoom(Math.max(1, zoom - 0.5))}
              />
              <Button
                title="확대"
                icon="zoomIn"
                disabled={zoom >= 3}
                tone="secondary"
                onPress={() => setZoom(Math.min(3, zoom + 0.5))}
              />
              <Button title="닫기" icon="close" onPress={() => setURL(null)} />
            </View>
            <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
              <ScrollView
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Image
                  accessibilityLabel="첨부 이미지 확대 보기"
                  source={{ uri: store.resolveImage(url) }}
                  resizeMode="contain"
                  style={{ width: 360 * zoom, height: 580 * zoom }}
                />
              </ScrollView>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </ImageContext.Provider>
  );
}
export function Attachment({ url }: { url?: string }) {
  useStore();
  const open = useImage();
  return url ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="첨부 이미지 확대"
      onPress={() => open(url)}
    >
      <Image
        source={{ uri: store.resolveImage(url) }}
        accessibilityLabel="첨부 이미지"
        resizeMode="contain"
        style={{ height: 180, width: "100%", borderRadius: radius.control }}
      />
    </Pressable>
  ) : null;
}
