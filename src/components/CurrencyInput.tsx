import type { InputHTMLAttributes } from 'react'

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const PREFIX = 'Rp '
const MAX_DIGITS = 12

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  /** Nilai mentah: hanya angka (boleh diawali "-" jika allowNegative). */
  value: string
  onChange: (value: string) => void
  allowNegative?: boolean
}

/** Rapikan teks apa pun menjadi nilai mentah (angka saja, tanpa nol di depan). */
const toRaw = (text: string, allowNegative: boolean): string => {
  const neg = allowNegative && text.includes('-')
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, MAX_DIGITS)
  if (digits === '' && !neg) return ''
  return `${neg ? '-' : ''}${digits}`
}

/** Nilai mentah -> tampilan, contoh "1500000" -> "Rp 1.500.000". */
export const toDisplay = (raw: string): string => {
  if (raw === '') return ''
  const neg = raw.startsWith('-')
  const digits = neg ? raw.slice(1) : raw
  if (digits === '') return '-'
  return `${neg ? '-' : ''}${PREFIX}${fmt.format(Number(digits))}`
}

/**
 * Input nominal rupiah: tampil "Rp 1.500.000", yang disimpan hanya angka.
 * Karakter selain angka diabaikan, sehingga salah ketik (titik, koma, huruf) tidak berpengaruh.
 */
export default function CurrencyInput({ value, onChange, allowNegative = false, onFocus, ...rest }: Props) {
  return (
    <input
      {...rest}
      type="text"
      inputMode={allowNegative ? 'text' : 'numeric'}
      autoComplete="off"
      data-prefix={PREFIX.length}
      value={toDisplay(value)}
      onFocus={(e) => {
        e.target.select()
        onFocus?.(e)
      }}
      onChange={(e) => {
        const el = e.target
        const caret = el.selectionStart ?? el.value.length
        const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length
        const next = toRaw(el.value, allowNegative)
        onChange(next)
        // Kembalikan posisi kursor setelah tampilan diformat ulang (titik ribuan bergeser).
        requestAnimationFrame(() => {
          const shown = el.value
          let pos = shown.length
          if (digitsBefore === 0) {
            pos = shown.search(/\d/) === -1 ? shown.length : shown.search(/\d/)
          } else {
            let seen = 0
            for (let i = 0; i < shown.length; i++) {
              if (/\d/.test(shown[i]) && ++seen === digitsBefore) {
                pos = i + 1
                break
              }
            }
          }
          if (document.activeElement === el) el.setSelectionRange(pos, pos)
        })
      }}
    />
  )
}
