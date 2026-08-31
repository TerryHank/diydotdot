import { useEffect, useMemo, useState } from 'react'
import Taro from '@tarojs/taro'
import { ScrollView, Text, View } from '@tarojs/components'
import { AppTabBar } from '@/components/app-tab-bar'
import {
  V14WarehouseLanding,
  type WarehouseFeature
} from '@/components/v14-warehouse-landing'
import { analyzePatternInventory } from '@/features/bead-warehouse/model'
import { usePatternStore } from '@/store/pattern-store'
import { useWarehouseStore } from '@/store/warehouse-store'
import { useUserStore } from '@/store/user-store'
import './index.scss'

export default function WarehousePage() {
  const isLoggedIn = useUserStore((state) => state.isLoggedIn)
  const nickname = useUserStore((state) => state.nickname)
  const colors = usePatternStore((state) => state.fullPaletteList)
  const colorSummary = usePatternStore((state) => state.colorSummary)
  const loadPalette = usePatternStore((state) => state.loadPalette)
  const quantities = useWarehouseStore((state) => state.quantities)
  const lowThreshold = useWarehouseStore((state) => state.lowThreshold)
  const [feature, setFeature] = useState<WarehouseFeature | null>(null)

  useEffect(() => {
    if (!colors.length) void loadPalette()
  }, [colors.length, loadPalette])

  const patternRequirements = useMemo(
    () => analyzePatternInventory(colorSummary, quantities),
    [colorSummary, quantities]
  )
  const inventoryRows = useMemo(
    () => colors.map((color) => ({ color, quantity: quantities[color.code] ?? 0 })),
    [colors, quantities]
  )
  const shortageRows = inventoryRows.filter(
    (row) => row.quantity <= lowThreshold
  )

  return (
    <View className='warehouse-page warehouse-page--weapp'>
      <ScrollView className='warehouse-page__scroll' scrollY>
        <V14WarehouseLanding
          onFeature={(nextFeature) => {
            if (!isLoggedIn) {
              void Taro.navigateTo({ url: '/pages/auth/index?next=%2Fpages%2Fwarehouse%2Findex' })
              return
            }
            setFeature(nextFeature)
          }}
          loggedIn={isLoggedIn}
          nickname={nickname}
          onLogin={() => void Taro.navigateTo({ url: isLoggedIn ? '/pages/user-profile/index' : '/pages/auth/index?next=%2Fpages%2Fwarehouse%2Findex' })}
        />
      </ScrollView>

      {feature ? (
        <View className='warehouse-mini-sheet'>
          <View className='warehouse-mini-sheet__mask' onClick={() => setFeature(null)} />
          <View className='warehouse-mini-sheet__panel'>
            <View className='warehouse-mini-sheet__header'>
              <Text>
                {feature === 'inventory'
                  ? '库存可视'
                  : feature === 'counting'
                    ? '自动算量'
                    : '缺豆预警'}
              </Text>
              <Text onClick={() => setFeature(null)}>×</Text>
            </View>
            {feature === 'inventory' ? (
              <ScrollView className='warehouse-mini-sheet__list' scrollY>
                {inventoryRows.map((row) => (
                  <View className='warehouse-mini-row' key={row.color.code}>
                    <View style={{ backgroundColor: row.color.hex }} />
                    <Text>{row.color.code}</Text>
                    <Text>{row.quantity} 颗</Text>
                  </View>
                ))}
              </ScrollView>
            ) : feature === 'counting' ? (
              patternRequirements.length ? (
                <ScrollView className='warehouse-mini-sheet__list' scrollY>
                  {patternRequirements.map((item) => (
                    <View className='warehouse-mini-row' key={item.code}>
                      <View style={{ backgroundColor: item.hex }} />
                      <Text>{item.code}</Text>
                      <Text>需要 {item.required} · 库存 {item.available}</Text>
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <Text className='warehouse-mini-sheet__empty'>请先生成或打开一张拼豆图纸</Text>
              )
            ) : shortageRows.length ? (
              <ScrollView className='warehouse-mini-sheet__list' scrollY>
                {shortageRows.map((row) => (
                  <View className='warehouse-mini-row warehouse-mini-row--warning' key={row.color.code}>
                    <View style={{ backgroundColor: row.color.hex }} />
                    <Text>{row.color.code}</Text>
                    <Text>{row.quantity ? `仅余 ${row.quantity} 颗` : '已缺货'}</Text>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Text className='warehouse-mini-sheet__empty'>当前没有缺豆预警</Text>
            )}
          </View>
        </View>
      ) : null}

      <AppTabBar current='warehouse' />
    </View>
  )
}
