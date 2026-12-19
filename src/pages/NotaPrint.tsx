import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import NotaSheet from '../components/NotaSheet'
import { getNota } from '../lib/api'
import type { NotaWithItems } from '../lib/types'

export default function NotaPrint() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [nota, setNota] = useState<NotaWithItems | null>(null)
  const [error, setError] = useState('')
  const printed = useRef(false)

  useEffect(() => {
    if (!id) return
    getNota(id)
      .then(setNota)
      .catch((e: Error) => setError(e.message))
  }, [id])

  useEffect(() => {
    if (!nota) return
    const previous = document.title
    document.title = nota.nota_no // jadi nama file saat "Simpan sebagai PDF"
    return () => {
      document.title = previous
    }
  }, [nota])

  useEffect(() => {
    if (nota && params.get('auto') === '1' && !printed.current) {
      printed.current = true
      let cancelled = false
      const waitImages = Promise.all(
        Array.from(document.images).map((img) =>
          img.complete ? null : new Promise<void>((res) => { img.onload = img.onerror = () => res() }),
        ),
      )
      waitImages.then(() => {
        if (!cancelled) setTimeout(() => window.print(), 300)
      })
      return () => {
        cancelled = true
      }
    }
  }, [nota, params])

  if (error) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <p className="error">{error}</p>
          <Link className="btn" to="/nota">Kembali ke daftar nota</Link>
        </div>
      </div>
    )
  }
  if (!nota) return <div className="center-screen muted">Memuat nota…</div>

  return (
    <div className="print-page">
      <div className="print-toolbar no-print">
        <button className="btn" onClick={() => navigate('/nota')}>Kembali</button>
        <button className="btn" onClick={() => navigate(`/nota/${nota.id}/edit`)}>Ubah nota</button>
        <button className="btn primary" onClick={() => window.print()}>Cetak</button>
        <span className="muted hint">Ukuran kertas A5, orientasi portrait, skala 100%. Matikan “Headers and footers” dan nyalakan “Background graphics” di dialog cetak.</span>
      </div>
      <NotaSheet
        notaNo={nota.nota_no}
        notaDate={nota.nota_date}
        supplier={nota.supplier_name}
        boxCount={nota.box_count}
        bongkar={nota.bongkar}
        adjustments={nota.adjustments}
        notes={nota.notes}
        items={nota.nota_items}
      />
    </div>
  )
}
