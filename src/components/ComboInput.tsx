import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { InputHTMLAttributes, KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

export interface ComboOption {
  value: string
  hint?: string
}

/** key = dipilih lewat keyboard (Enter), pointer = diketuk/diklik */
export type PickSource = 'key' | 'pointer'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onKeyDown' | 'type' | 'role'> {
  value: string
  options: ComboOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onTextChange: (text: string) => void
  onPick: (option: ComboOption, via: PickSource) => void
  /** Dipanggil untuk tombol yang tidak dipakai daftar pilihan (mis. pindah sel dengan panah/Enter). */
  onNavKey: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Teks saat tidak ada pilihan yang cocok. */
  emptyText: string
  /** Label tombol panah daftar. */
  buttonLabel: string
}

const norm = (s: string): string => s.trim().toLowerCase()

interface Place {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

/**
 * Kolom isian dengan daftar pilihan: bisa diketik langsung atau dipilih dari daftar.
 *  - Daftar terbuka saat kolom diketuk/diklik, saat mengetik, atau lewat tombol panah.
 *  - Daftar terbuka: panah atas/bawah memilih, Enter mengambil pilihan, Esc menutup.
 *  - Daftar tertutup: panah dan Enter diteruskan ke onNavKey (pindah sel); Alt+↓ atau F4 membuka daftar.
 */
export default function ComboInput({
  value,
  options,
  open,
  onOpenChange,
  onTextChange,
  onPick,
  onNavKey,
  emptyText,
  buttonLabel,
  onBlur,
  onFocus,
  className,
  ...rest
}: Props) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const popupRef = useRef<HTMLUListElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const inPopup = useRef(false)
  const suppressBlur = useRef(false)
  const [hi, setHi] = useState(-1)
  const [place, setPlace] = useState<Place | null>(null)

  const query = norm(value)
  const exact = options.some((o) => norm(o.value) === query)
  const filtered =
    !query || exact
      ? options
      : [...options.filter((o) => norm(o.value).startsWith(query)), ...options.filter((o) => !norm(o.value).startsWith(query) && norm(o.value).includes(query))]

  /* Saat dibuka: sorot pilihan yang sedang terpilih (jika ada) */
  useEffect(() => {
    if (!open) return
    setHi(exact ? filtered.findIndex((o) => norm(o.value) === query) : -1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  /* Posisi daftar mengikuti kolom (fixed, supaya tidak terpotong tabel) dan menyesuaikan keyboard HP */
  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const el = inputRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vv = window.visualViewport
      const vTop = vv?.offsetTop ?? 0
      const vHeight = vv?.height ?? window.innerHeight
      // Bilah simpan yang menempel di bawah (HP) ikut mengurangi ruang yang tersedia
      const bar = document.querySelector('.form-actions')
      const barTop = bar && getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().top : Infinity
      const below = Math.min(vTop + vHeight, barTop) - rect.bottom - 8
      const above = rect.top - vTop - 8
      const up = below < 190 && above > below
      const width = Math.max(rect.width, 190)
      const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8))
      setPlace(
        up
          ? { left, width, bottom: window.innerHeight - rect.top + 2, maxHeight: Math.max(120, Math.min(300, above)) }
          : { left, width, top: rect.bottom + 2, maxHeight: Math.max(120, Math.min(300, below)) },
      )
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
    }
  }, [open, filtered.length])

  /* Ketuk di luar menutup daftar (juga saat kolom belum difokuskan) */
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (popupRef.current?.contains(t) || wrapRef.current?.contains(t)) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open, onOpenChange])

  /* Pilihan yang disorot selalu terlihat */
  useEffect(() => {
    if (!open || hi < 0) return
    popupRef.current?.querySelector(`[data-idx="${hi}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [hi, open])

  const pick = (o: ComboOption, via: PickSource) => {
    onOpenChange(false)
    onPick(o, via)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = filtered.length
    if (open) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onOpenChange(false)
        return
      }
      if (n > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setHi((h) => (h + 1) % n)
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setHi((h) => (h <= 0 ? n - 1 : h - 1))
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (hi >= 0 && hi < n) pick(filtered[hi], 'key')
          else if (n === 1) pick(filtered[0], 'key')
          return
        }
      }
    } else if ((e.key === 'ArrowDown' && e.altKey) || e.key === 'F4') {
      // Daftar tertutup: panah biasa dipakai pindah sel, jadi daftar dibuka dengan Alt+↓ atau F4.
      e.preventDefault()
      onOpenChange(true)
      return
    }
    onNavKey(e)
  }

  return (
    <div className="combo" ref={wrapRef}>
      <input
        {...rest}
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        autoComplete="off"
        className={`${className ?? ''} combo-input`}
        value={value}
        onFocus={(e) => {
          e.target.select()
          onFocus?.(e)
        }}
        onClick={() => onOpenChange(true)}
        onChange={(e) => {
          const text = e.target.value
          onTextChange(text)
          // Cocok persis dengan salah satu pilihan: tutup daftar supaya panah bisa dipakai pindah sel.
          onOpenChange(!options.some((o) => norm(o.value) === norm(text)))
        }}
        onBlur={(e) => {
          onBlur?.(e)
          if (inPopup.current || suppressBlur.current) return
          onOpenChange(false)
        }}
        onKeyDown={handleKeyDown}
      />
      <button
        type="button"
        tabIndex={-1}
        className="combo-btn"
        aria-label={buttonLabel}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) return onOpenChange(false)
          // Di HP: tutup keyboard supaya daftar pilihan terlihat penuh.
          if (window.matchMedia('(pointer: coarse)').matches && document.activeElement === inputRef.current) {
            suppressBlur.current = true
            inputRef.current?.blur()
            setTimeout(() => (suppressBlur.current = false), 0)
          }
          onOpenChange(true)
        }}
      >
        ▾
      </button>

      {open &&
        place &&
        createPortal(
          <ul
            id={listId}
            ref={popupRef}
            role="listbox"
            className="combo-list"
            style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
            onPointerDown={() => {
              inPopup.current = true
              setTimeout(() => (inPopup.current = false), 400)
            }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {filtered.length === 0 && <li className="combo-empty">{emptyText}</li>}
            {filtered.map((o, i) => (
              <li
                key={o.value}
                role="option"
                data-idx={i}
                aria-selected={i === hi}
                className={`combo-opt ${i === hi ? 'hi' : ''} ${norm(o.value) === query ? 'cur' : ''}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o, 'pointer')}
              >
                <span>{o.value}</span>
                {o.hint && <span className="combo-hint">{o.hint}</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  )
}
