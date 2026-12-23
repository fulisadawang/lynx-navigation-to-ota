/**
 * Installs ES2021/ES2022 standard built-ins (`Object.hasOwn`, `Array.prototype.at`,
 * `String.prototype.at`, `String.prototype.replaceAll`) required by `@tanstack/charts`
 * when running inside PrimJS / QuickJS 4.3.
 */
export function installPrimJsChartCompat(): void {
  const objCtor = Object as unknown as {
    hasOwn?: (target: object, key: PropertyKey) => boolean
  }
  if (typeof objCtor.hasOwn !== 'function') {
    const hasOwnProp = Object.prototype.hasOwnProperty
    Object.defineProperty(Object, 'hasOwn', {
      value(target: unknown, key: PropertyKey): boolean {
        if (target === null || target === undefined) {
          throw new TypeError('Cannot convert undefined or null to object')
        }
        return hasOwnProp.call(Object(target), key)
      },
      configurable: true,
      writable: true,
    })
  }

  const arrProto = Array.prototype as unknown as {
    at?: <T>(this: T[], index: number) => T | undefined
  }
  if (typeof arrProto.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
      value<T>(this: T[], index: number): T | undefined {
        const len = this.length >>> 0
        let rel = Math.trunc(Number(index) || 0)
        if (rel < 0) rel += len
        if (rel < 0 || rel >= len) return undefined
        return this[rel]
      },
      configurable: true,
      writable: true,
    })
  }

  const strProto = String.prototype as unknown as {
    at?: (this: string, index: number) => string | undefined
    replaceAll?: (
      this: string,
      searchValue: string | RegExp,
      replaceValue: string | ((substring: string, ...args: unknown[]) => string),
    ) => string
  }
  if (typeof strProto.at !== 'function') {
    Object.defineProperty(String.prototype, 'at', {
      value(this: string, index: number): string | undefined {
        const str = String(this)
        const len = str.length
        let rel = Math.trunc(Number(index) || 0)
        if (rel < 0) rel += len
        if (rel < 0 || rel >= len) return undefined
        return str.charAt(rel)
      },
      configurable: true,
      writable: true,
    })
  }

  if (typeof strProto.replaceAll !== 'function') {
    Object.defineProperty(String.prototype, 'replaceAll', {
      value(
        this: string,
        searchValue: string | RegExp,
        replaceValue: string | ((substring: string, ...args: unknown[]) => string),
      ): string {
        const str = String(this)
        if (searchValue instanceof RegExp) {
          if (!searchValue.global) {
            throw new TypeError(
              'String.prototype.replaceAll called with a non-global RegExp argument',
            )
          }
          return str.replace(searchValue, replaceValue as never)
        }
        const needle = String(searchValue)
        if (typeof replaceValue === 'function') {
          if (needle === '') {
            let out = replaceValue('', 0, str)
            for (let i = 0; i < str.length; i += 1) {
              out += str[i]! + replaceValue('', i + 1, str)
            }
            return out
          }
          let out = ''
          let start = 0
          while (true) {
            const idx = str.indexOf(needle, start)
            if (idx === -1) {
              out += str.slice(start)
              break
            }
            out += str.slice(start, idx) + replaceValue(needle, idx, str)
            start = idx + needle.length
          }
          return out
        }
        return str.split(needle).join(String(replaceValue))
      },
      configurable: true,
      writable: true,
    })
  }
}

installPrimJsChartCompat()
