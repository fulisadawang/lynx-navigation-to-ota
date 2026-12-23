import { useState } from '@lynx-js/react'
import { navigate } from '../../lib/navigation.js'
import { ThemeProvider, useTheme } from '../../lib/theme.js'
import { SafeAreaView } from '../../components/SafeAreaView.js'
import type { BundleName } from '../../lib/routes.js'

import './App.css'

interface DemoItem {
  title: string
  description: string
  bundle: BundleName
  icon: string
}

interface Category {
  name: string
  icon: string
  color: string
  items: DemoItem[]
}

const CATEGORIES: Category[] = [
  {
    name: 'Web & Native',
    icon: '\u{1F9E9}',
    color: '#0ea5e9',
    items: [
      {
        title: 'Web 标准 & 30+ 原生能力验收',
        description: 'Web crypto, WebSocket, Cookie, Streaming Fetch/SSE, SecureStorage & 38 native modules',
        bundle: 'web-native-capabilities.lynx.bundle',
        icon: '\u{1F6E1}',
      },
      {
        title: 'SVG 图表 & Glass / XElement 增强',
        description: '@tanstack/charts SVG vector charts, Liquid Glass blur-view, autofill inputs & Apple Sign-In',
        bundle: 'svg-charts.lynx.bundle',
        icon: '\u{1F4CA}',
      },
      {
        title: 'AI 流式助手（原生 <markdown> + SSE 打字机）',
        description: 'Native Lynx 4.3 <markdown> typewriter, LynxEventSource SSE & ReadableStream UTF-8 streaming',
        bundle: 'ai-markdown-stream.lynx.bundle',
        icon: '\u2728',
      },
    ],
  },
  {
    name: 'Canvas',
    icon: '\u{1F3A8}',
    color: '#7c3aed',
    items: [
      {
        title: 'Solar System',
        description: '3D brass orrery, date dial, and planet textures',
        bundle: 'canvas-solar-system.lynx.bundle',
        icon: '\u{1FA90}',
      },
      {
        title: 'Canvas Element',
        description: 'Three.js WebGL2 lit TorusKnot with soft shadows',
        bundle: 'canvas-element.lynx.bundle',
        icon: '\u{1F300}',
      },
      {
        title: 'Canvas 2D',
        description: 'Gradient bar chart, signature PNG, and 2D texture cube',
        bundle: 'canvas-2d.lynx.bundle',
        icon: '\u{1F5BC}',
      },
      {
        title: 'Canvas E2E',
        description: 'WebGL2, 2D filter, ImageBitmap, and clock checks',
        bundle: 'canvas-e2e.lynx.bundle',
        icon: '\u2705',
      },
    ],
  },
  {
    name: 'Scheme',
    icon: '\u{1F517}',
    color: '#25f4ee',
    items: [
      {
        title: 'Interactive Builder',
        description: 'Build scheme URLs with live preview',
        bundle: 'scheme-builder.lynx.bundle',
        icon: '\u{1F527}',
      },
      {
        title: 'Container Style Presets',
        description: 'Pre-configured scheme examples',
        bundle: 'scheme-presets.lynx.bundle',
        icon: '\u{1F3A8}',
      },
    ],
  },
  {
    name: 'Navigation',
    icon: '\u{1F9ED}',
    color: '#fe2c3a',
    items: [
      {
        title: 'navigate() Basics',
        description: 'Open pages with params and custom data',
        bundle: 'nav-basic.lynx.bundle',
        icon: '\u{27A1}',
      },
      {
        title: 'Chain Navigation',
        description: 'Multi-level page stack A \u2192 B \u2192 C',
        bundle: 'nav-chain.lynx.bundle',
        icon: '\u{26D3}',
      },
    ],
  },
  {
    name: 'GlobalProps',
    icon: '\u{1F4F1}',
    color: '#009995',
    items: [
      {
        title: 'Device & OS Info',
        description: 'OS, device, locale, SDK version, accessibility',
        bundle: 'gp-device.lynx.bundle',
        icon: '\u{1F4BB}',
      },
      {
        title: 'Screen & Safe Area',
        description: 'Screen dimensions, safe area, status bar',
        bundle: 'gp-screen.lynx.bundle',
        icon: '\u{1F4D0}',
      },
    ],
  },
  {
    name: 'Storage',
    icon: '\u{1F4BE}',
    color: '#ff9500',
    items: [
      {
        title: 'setItem / getItem',
        description: 'Persistent key-value storage with TTL',
        bundle: 'storage-demo.lynx.bundle',
        icon: '\u{1F5C4}',
      },
    ],
  },
  {
    name: 'Media',
    icon: '\u{1F3AC}',
    color: '#af52de',
    items: [
      {
        title: 'chooseMedia',
        description: 'Pick images and videos from album or camera',
        bundle: 'media-choose.lynx.bundle',
        icon: '\u{1F4F7}',
      },
      {
        title: 'Upload',
        description: 'Upload files and images to server',
        bundle: 'media-upload.lynx.bundle',
        icon: '\u{2B06}',
      },
      {
        title: 'Download & Save',
        description: 'Download files and save data URLs',
        bundle: 'media-download.lynx.bundle',
        icon: '\u{2B07}',
      },
    ],
  },
  {
    name: 'Map',
    icon: '\u{1F5FA}',
    color: '#087cf9',
    items: [
      {
        title: '高德地图 <LynxMapMarker>（JSX 自定义气泡大头针）',
        description: 'Declarative ReactLynx JSX custom map marker, offscreen snapshot & refreshMarker UIMethod',
        bundle: 'map-custom-marker.lynx.bundle',
        icon: '\u{1F4CC}',
      },
    ],
  },
]

function ShowcaseContent() {
  const { resolved } = useTheme()
  const isDark = resolved === 'dark'
  const [searchQuery, setSearchQuery] = useState('')
  const queryItems = (lynx.__globalProps as any)?.queryItems || {}
  const scrollTarget = queryItems.category ? `category-${queryItems.category}` : ''

  const dk = (base: string) => `${base} ${isDark ? `${base}--dark` : `${base}--light`}`

  const handleSearch = (event: { detail: { value: string } }) => {
    'background only'
    setSearchQuery(event.detail.value.trim().toLowerCase())
  }

  const handleItemTap = (bundle: string, title: string) => {
    'background only'
    const isCanvasDemo = bundle.startsWith('canvas-')
    const isImmersiveCanvas = bundle === 'canvas-solar-system.lynx.bundle'
    const isNativeCapDemo = bundle === 'web-native-capabilities.lynx.bundle'
    const isSvgChartsDemo = bundle === 'svg-charts.lynx.bundle'
    const isMapCustomMarkerDemo = bundle === 'map-custom-marker.lynx.bundle'
    const isAiMarkdownStreamDemo = bundle === 'ai-markdown-stream.lynx.bundle'
    const isStandardLightDemo =
      isNativeCapDemo || isSvgChartsDemo || isMapCustomMarkerDemo || isAiMarkdownStreamDemo
    navigate({
      path: bundle,
      options: {
        params: isImmersiveCanvas
          ? {
              title,
              fullscreen: '1',
              showToolbar: '0',
              showNavigationBar: '0',
              container_bg_color: '#08090f',
              loading_bg_color: '#08090f',
              force_theme_style: 'dark',
            }
          : (isCanvasDemo || isStandardLightDemo)
            ? {
                title,
                fullscreen: '0',
                showToolbar: '1',
                showNavigationBar: '1',
                container_bg_color: isStandardLightDemo ? '#f4f6f9' : '#fafafa',
                nav_bar_color: '#ffffff',
                title_color: '#000000',
                loading_bg_color: isStandardLightDemo ? '#f4f6f9' : '#fafafa',
              }
            : {
                title,
                container_bg_color: '#000000',
                nav_bar_color: '#000000',
                title_color: '#FFFFFF',
                loading_bg_color: '#000000',
                force_theme_style: 'dark',
              },
      },
    }, () => {})
  }

  const filteredCategories = searchQuery.length > 0
    ? CATEGORIES.map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.title.toLowerCase().includes(searchQuery) ||
            item.description.toLowerCase().includes(searchQuery) ||
            cat.name.toLowerCase().includes(searchQuery)
        ),
      })).filter((cat) => cat.items.length > 0)
    : CATEGORIES

  const totalResults = filteredCategories.reduce((sum, cat) => sum + cat.items.length, 0)

  return (
    <view className={dk('showcase-root')}>
      {/* Search Bar */}
      <view className="showcase-search-wrap">
        <view className={dk('showcase-search-bar')}>
          <text className={dk('showcase-search-icon')}>{'\u{1F50D}'}</text>
          <input
            className={`showcase-search-input ${isDark ? 'showcase-search-input--dark' : 'showcase-search-input--light'}`}
            bindinput={handleSearch}
            placeholder="Search demos..."
            style={{ color: isDark ? '#ffffff' : '#000000' }}
          />
        </view>
        {searchQuery.length > 0 ? (
          <text className={dk('showcase-search-count')}>
            {totalResults} {totalResults === 1 ? 'result' : 'results'}
          </text>
        ) : null}
      </view>

      {/* Content */}
      <scroll-view className="showcase-scroll" scroll-orientation="vertical" scroll-into-view={scrollTarget}>
        <view className="showcase-list">
          {filteredCategories.length === 0 ? (
            <view className="showcase-empty">
              <text className="showcase-empty-icon">{'\u{1F50E}'}</text>
              <text className={dk('showcase-empty-text')}>
                No demos matching "{searchQuery}"
              </text>
            </view>
          ) : null}
          {filteredCategories.map((category) => (
            <view key={category.name} id={`category-${category.name}`} className="category-section">
              {/* Category Header */}
              <view className="category-header">
                <view className="category-icon-circle" style={{ backgroundColor: `${category.color}18` }}>
                  <text className="category-icon">{category.icon}</text>
                </view>
                <text
                  className={dk('category-name')}
                  style={{ color: category.color }}
                >
                  {category.name}
                </text>
                <view className="category-count-badge" style={{ backgroundColor: `${category.color}20` }}>
                  <text className="category-count-text" style={{ color: category.color }}>
                    {category.items.length}
                  </text>
                </view>
              </view>

              {/* Demo Items */}
              <view className={dk('category-card')}>
                {category.items.map((item, index) => (
                  <view key={item.title}>
                    <view
                      className="menu-item"
                      bindtap={() => handleItemTap(item.bundle, item.title)}
                    >
                      <view
                        className="menu-item-icon"
                        style={{ backgroundColor: `${category.color}15` }}
                      >
                        <text className="menu-item-icon-text">{item.icon}</text>
                      </view>
                      <view className="menu-item-content">
                        <text className={dk('menu-item-title')}>
                          {item.title}
                        </text>
                        <text className={dk('menu-item-desc')}>
                          {item.description}
                        </text>
                      </view>
                      <text className={dk('menu-item-arrow')}>
                        {'\u203A'}
                      </text>
                    </view>
                    {index < category.items.length - 1 ? (
                      <view className={dk('menu-item-divider')} />
                    ) : null}
                  </view>
                ))}
              </view>
            </view>
          ))}

          {/* Bottom spacer */}
          <view className="showcase-bottom-spacer" />
        </view>
      </scroll-view>
    </view>
  )
}

export function App() {
  return (
    <ThemeProvider>
      <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
        <ShowcaseContent />
      </SafeAreaView>
    </ThemeProvider>
  )
}
