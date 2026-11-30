'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import GHCLogo from '../../components/GHCLogo'
import { DEMO_QUIZ } from '../../../lib/academy/aula-model-types'
import type { AulaBlock, AulaModel, AulaSection } from '../../../lib/academy/aula-model-types'
import { buildAulaUnits, groupAulaChapters, chapterNavigationLabel } from '../../../lib/academy/aula-units'
import { GHC_PASS_PERCENT, scoreSingleChoice } from '../../../lib/academy/assessment-policy'
import styles from './aula.module.css'

const DEMO_BATCH = '7de72c9d-27f1-46a0-b739-1a51950c9c28'
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
)

type Screen = 'loading' | 'ready' | 'denied' | 'error'
type Tab = 'learn' | 'case' | 'quiz'

function sectionLabel(section: AulaSection) {
  if (section.kind === 'orientation') return 'Contexto'
  if (section.kind === 'practice') return 'Actividad'
  if (section.kind === 'references') return 'Fuentes'
  if (section.kind === 'glossary') return 'Glosario'
  return 'Lección'
}

function OriginalWordFigure({ batchId, block }: { batchId: string; block: AulaBlock }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  useEffect(() => {
    let cancelled = false
    let blobUrl: string | null = null
    const load = async () => {
      if (!block.mediaId) { setStatus('unavailable'); return }
      try {
        const { data } = await supabase.auth.getSession()
        const token = data.session?.access_token
        if (!token) throw new Error('SESSION_REQUIRED')
        const query = new URLSearchParams({ id: batchId, media: block.mediaId })
        const response = await fetch('/api/academy/import/staging/media?' + query.toString(), {
          headers: { Authorization: 'Bearer ' + token },
          method: 'GET',
          cache: 'no-store'
        })
        const type = response.headers.get('content-type') || ''
        if (!response.ok || !/^image\/(png|jpeg|webp|gif)$/.test(type)) throw new Error('MEDIA_UNAVAILABLE')
        const original = await response.blob()
        if (original.size > 8 * 1024 * 1024) throw new Error('MEDIA_TOO_LARGE')
        if (cancelled) return
        blobUrl = URL.createObjectURL(original)
        setImageUrl(blobUrl)
        setStatus('ready')
      } catch {
        if (!cancelled) setStatus('unavailable')
      }
    }
    void load()
    return () => {
      cancelled = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [batchId, block.mediaId])

  if (status !== 'ready' || !imageUrl) return (
    <div className={styles.unavailableAsset} role="status">
      {status === 'loading' ? 'Recuperando figura original de la biblioteca privada…'
        : 'No se pudo mostrar esta figura. El documento original permanece guardado para revisión editorial.'}
    </div>
  )
  const alt = /^(Picture\s*\d+|image\d+\.\w+|Imagen)$/i.test(block.text.trim())
    ? 'Figura original del documento; descripción accesible pendiente de revisión'
    : block.text
  return (
    <figure className={styles.originalFigure}>
      <img src={imageUrl} alt={alt}/>
      <figcaption>Figura del Word original · vista privada pendiente de aprobación editorial.</figcaption>
    </figure>
  )
}

function StudyBlock({ block, index, batchId }: { block: AulaBlock, index: number, batchId: string }) {
  if (block.kind === 'heading') {
    if (block.level === 1) return <h2 className={styles.contentTitle}>{block.text}</h2>
    if (block.level === 2) return <h3 className={styles.contentSubtitle}>{block.text}</h3>
    return <h4 className={styles.contentSmallTitle}>{block.text}</h4>
  }
  if (block.kind === 'list_item') return (
    <div className={styles.listLine}>
      <span aria-hidden="true" className={styles.listMarker}>{block.listType === 'numbered' ? (index + 1) + '.' : '•'}</span>
      <span>{block.text}</span>
    </div>
  )
  if (block.kind === 'table' && block.cells) return (
    <div className={styles.tableScroller}>
      <table className={styles.table}><tbody>
        {block.cells.map((row, i) => (
          <tr key={i}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>
        ))}
      </tbody></table>
    </div>
  )
  if (block.kind === 'image') return <OriginalWordFigure block={block} batchId={batchId} />
  return <p className={styles.prose}>{block.text}</p>
}


type VisualAsset = {file:string;src:string;alt:string;credit:string;licence:string;licenceUrl:string}
type Exploration = {title:string;assets:string[];steps:string[][];question:string;options:string[];correct:number;feedback:string}
const scienceMedia: Record<string,VisualAsset> = {
  "heart": {
    "file": "Blausen_0462_HeartAnatomy-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/0/02/Blausen_0462_HeartAnatomy-es.png",
    "alt": "Corte del corazón: cámaras, válvulas y grandes arterias",
    "credit": "BruceBlaus / Blausen Medical 2014; traducción AAbelardoo",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "circulation": {
    "file": "2101_Blood_Flow_Through_the_Heart_esp.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/1/11/2101_Blood_Flow_Through_the_Heart_esp.jpg",
    "alt": "Circuitos pulmonar y sistémico con corazón, pulmones, vasos y tejidos",
    "credit": "OpenStax College (2013); versión española Posible2006",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "lungs": {
    "file": "Blausen_0770_RespiratorySystem_02-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/f/f6/Blausen_0770_RespiratorySystem_02-es.png",
    "alt": "Aparato respiratorio: vías aéreas, bronquios, pulmones y diafragma",
    "credit": "BruceBlaus / Blausen Medical 2014; traducción Ortisa",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "pleura": {
    "file": "2313_The_Lung_Pleurea.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/0/0d/2313_The_Lung_Pleurea.jpg",
    "alt": "Corte torácico y detalle de pleura visceral, parietal y cavidad pleural",
    "credit": "OpenStax College / Cenveo, Anatomy & Physiology (2013)",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "breathing": {
    "file": "2316_Inspiration_and_Expiration.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/8/8c/2316_Inspiration_and_Expiration.jpg",
    "alt": "Inspiración y espiración: diafragma y caja torácica",
    "credit": "OpenStax College, Anatomy & Physiology (2013)",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "alveoli": {
    "file": "Alveoli.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8b/Alveoli.svg/1280px-Alveoli.svg.png",
    "alt": "Alvéolo y capilar: intercambio de O₂ y CO₂",
    "credit": "helix84, Wikimedia Commons",
    "licence": "CC BY 2.5",
    "licenceUrl": "https://creativecommons.org/licenses/by/2.5/"
  }
}
const scienceLabs: Record<string,Exploration> = {
  "heart": {
    "title": "Sigue la sangre a través del corazón",
    "assets": [
      "heart",
      "circulation"
    ],
    "steps": [
      [
        "Corazón derecho",
        "Localiza la aurícula y el ventrículo derechos; la sangre venosa atraviesa la válvula tricúspide."
      ],
      [
        "Pulmones",
        "Desde el ventrículo derecho, la sangre llega a los capilares pulmonares y se intercambian gases."
      ],
      [
        "Corazón izquierdo",
        "Las venas pulmonares conducen sangre oxigenada a la aurícula izquierda. Después atraviesa la válvula mitral."
      ],
      [
        "Tejidos",
        "El ventrículo izquierdo impulsa sangre hacia la aorta. Los tejidos extraen oxígeno."
      ]
    ],
    "question": "¿Qué vaso lleva sangre con menor contenido de oxígeno del corazón a los pulmones?",
    "options": [
      "Aorta",
      "Arteria pulmonar",
      "Vena pulmonar"
    ],
    "correct": 1,
    "feedback": "La arteria pulmonar sale del ventrículo derecho. Arterias y venas se definen por el sentido del flujo."
  },
  "airways": {
    "title": "Explora el aparato respiratorio",
    "assets": [
      "lungs"
    ],
    "steps": [
      [
        "Vías superiores",
        "Localiza nariz, faringe y laringe, que conducen el aire hacia la tráquea."
      ],
      [
        "Árbol bronquial",
        "Sigue la tráquea hasta los bronquios y sus ramificaciones en bronquiolos."
      ],
      [
        "Zona respiratoria",
        "Identifica los alvéolos, donde se produce el intercambio de gases."
      ]
    ],
    "question": "¿Dónde tiene lugar principalmente el intercambio gaseoso?",
    "options": [
      "Tráquea",
      "Laringe",
      "Alvéolos"
    ],
    "correct": 2,
    "feedback": "Los alvéolos y capilares adyacentes forman la superficie de intercambio."
  },
  "pleura": {
    "title": "Pulmones, pleuras y caja torácica",
    "assets": [
      "pleura"
    ],
    "steps": [
      [
        "Pleura visceral",
        "En la ampliación derecha, identifica la membrana adherida al pulmón (visceral pleura)."
      ],
      [
        "Pleura parietal",
        "Identifica la membrana que reviste la pared torácica (parietal pleura)."
      ],
      [
        "Cavidad pleural",
        "Entre ambas hojas hay un espacio potencial con una fina película de líquido que facilita el deslizamiento."
      ],
      [
        "Mecánica torácica",
        "Al aumentar el volumen torácico, se favorece la expansión pulmonar y disminuye la presión alveolar respecto al ambiente."
      ]
    ],
    "question": "¿Qué hoja recubre directamente el pulmón?",
    "options": [
      "Pleura parietal",
      "Pleura visceral",
      "Músculo intercostal"
    ],
    "correct": 1,
    "feedback": "La visceral recubre el pulmón; la parietal reviste la pared torácica."
  },
  "breathing": {
    "title": "Compara inspiración y espiración",
    "assets": [
      "breathing"
    ],
    "steps": [
      [
        "Inspiración",
        "Observa la izquierda. El diafragma se contrae y desciende; aumenta el volumen torácico y entra aire."
      ],
      [
        "Espiración tranquila",
        "Observa la derecha. El diafragma se relaja; el retroceso elástico favorece la salida del aire."
      ],
      [
        "Ejercicio",
        "Al aumentar la demanda, participan más músculos respiratorios. La espiración puede hacerse activa."
      ]
    ],
    "question": "¿Por qué entra aire al inspirar?",
    "options": [
      "El diafragma empuja aire directamente",
      "La presión alveolar cae respecto a la atmosférica",
      "Los pulmones se contraen activamente"
    ],
    "correct": 1,
    "feedback": "El flujo depende del gradiente de presión producido por los cambios de volumen torácico."
  },
  "exchange": {
    "title": "Del aire a la sangre",
    "assets": [
      "alveoli"
    ],
    "steps": [
      [
        "Ventilación",
        "Movimiento de aire hacia y desde los pulmones."
      ],
      [
        "Difusión",
        "El O₂ pasa del alvéolo a la sangre y el CO₂ en sentido contrario, según gradientes de presión parcial."
      ],
      [
        "Perfusión",
        "Flujo de sangre por los capilares pulmonares. No equivale al paso de oxígeno por la membrana."
      ]
    ],
    "question": "¿Qué concepto describe el flujo sanguíneo por los capilares?",
    "options": [
      "Ventilación",
      "Difusión",
      "Perfusión"
    ],
    "correct": 2,
    "feedback": "La perfusión aporta sangre; la ventilación aporta aire; la difusión permite el intercambio."
  }
}

function resolveExploration(module: unknown,title:string,parent:string,unit:number) {
  if (Number(module)!==4) return null
  if (title.startsWith('2.1.') || (parent.startsWith('2. ') && unit===0)) return scienceLabs.heart
  if (title.startsWith('8.1.')) return scienceLabs.pleura
  if (title.startsWith('8.2.')) return scienceLabs.breathing
  if (parent.startsWith('8. ') && unit===0) return scienceLabs.airways
  if (parent.startsWith('9. ') && (unit===0 || title.startsWith('9.1.'))) return scienceLabs.exchange
  return null
}

function ScientificFigure({asset}:{asset:VisualAsset}) {
  const [failed,setFailed]=useState(false)
  const source='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(asset.file)
  return <figure className={styles.scientificFigure}>
    {failed ? <p role="status">No se pudo cargar el recurso externo. <a href={source} target="_blank" rel="noreferrer">Consultar figura original</a>.</p> :
      <a href={asset.src} target="_blank" rel="noreferrer" aria-label="Ampliar ilustración"><img src={asset.src} alt={asset.alt} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/></a>}
    <figcaption>{asset.alt}. <a href={source} target="_blank" rel="noreferrer">{asset.credit}</a> · <a href={asset.licenceUrl} target="_blank" rel="noreferrer">{asset.licence}</a> · Sin modificaciones. <a href={asset.src} target="_blank" rel="noreferrer">Ampliar</a>.</figcaption>
  </figure>
}

function ScientificExploration({data}:{data:Exploration}) {
  const [step,setStep]=useState(0)
  const [answer,setAnswer]=useState<number|null>(null)
  const [checked,setChecked]=useState(false)
  return <section className={styles.scienceLab} aria-label={data.title}>
    <div className={styles.scienceLabHeader}><small>LABORATORIO VISUAL · EXPLORACIÓN GUIADA</small><h3>{data.title}</h3><p>Observa la anatomía, selecciona cada fase y comprueba tu comprensión.</p></div>
    {data.assets.map(id=><ScientificFigure key={id} asset={scienceMedia[id]}/>)}
    <div className={styles.scienceSteps} role="group" aria-label="Explorar estructuras y fases">{data.steps.map((item,i)=><button type="button" key={item[0]} aria-pressed={i===step} onClick={()=>setStep(i)}>{item[0]}</button>)}</div>
    <div className={styles.scienceDetail} aria-live="polite"><strong>{data.steps[step][0]}</strong><p>{data.steps[step][1]}</p></div>
    <div className={styles.scienceQuiz}><small>COMPROBACIÓN FORMATIVA · SIN NOTA OFICIAL</small><h4>{data.question}</h4>
      <div role="group" aria-label="Elige una respuesta">{data.options.map((option,i)=><button type="button" key={option} aria-pressed={answer===i} onClick={()=>{setAnswer(i);setChecked(false)}}>{option}</button>)}</div>
      <button type="button" className={styles.primaryButton} disabled={answer===null} onClick={()=>setChecked(true)}>Comprobar respuesta</button>
      {checked&&<p role="status"><strong>{answer===data.correct?'Correcto.':'Revisa el concepto.'}</strong> {data.feedback}</p>}
    </div>
  </section>
}

function VentilationLab() {
  const [volume,setVolume]=useState(500)
  const [rate,setRate]=useState(12)
  return <section className={styles.scienceLab} aria-label="Simulación didáctica de ventilación">
    <div className={styles.scienceLabHeader}><small>LABORATORIO DE FISIOLOGÍA</small><h3>¿Respirar más rápido equivale a ventilar mejor?</h3><p>Modifica el volumen corriente y la frecuencia. Modelo simplificado, con espacio muerto supuesto de 150 ml; no es una medición clínica.</p></div>
    <div className={styles.scienceDetail}>
      <label>Volumen corriente: <strong>{volume} ml</strong><input type="range" min="200" max="1000" step="50" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label>
      <label>Frecuencia respiratoria: <strong>{rate} resp/min</strong><input type="range" min="6" max="35" value={rate} onChange={e=>setRate(Number(e.target.value))}/></label>
      <div className={styles.scienceMetrics}><div>Ventilación minuto<strong>{(volume*rate/1000).toFixed(2)} L/min</strong></div><div>Ventilación alveolar estimada<strong>{((volume-150)*rate/1000).toFixed(2)} L/min</strong></div></div>
      <p>Compara 500 ml × 12 con 250 ml × 24. La ventilación minuto coincide, pero la alveolar es distinta.</p>
    </div>
  </section>
}

export default function AcademicAulaModel() {
  const router = useRouter()
  const [screen, setScreen] = useState<Screen>('loading')
  const [error, setError] = useState('')
  const [model, setModel] = useState<AulaModel | null>(null)
  const [selected, setSelected] = useState(0)
  const [expandedChapters, setExpandedChapters] = useState<string[]>([])
  const lessonStartRef = useRef<HTMLElement | null>(null)
  const navigationRef = useRef<HTMLElement | null>(null)
  const [tab, setTab] = useState<Tab>('learn')
  const [focus, setFocus] = useState(false)
  const [completed, setCompleted] = useState<string[]>([])
  const [progressState, setProgressState] = useState<'loading' | 'saved' | 'unavailable'>('loading')
  const [progressError, setProgressError] = useState('')
  const [savingProgress, setSavingProgress] = useState(false)
  const [caseChoice, setCaseChoice] = useState<number | null>(null)
  const [caseShown, setCaseShown] = useState(false)
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [graded, setGraded] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const { data: identity, error: userError } = await supabase.auth.getUser()
        if (userError || !identity?.user) {
          router.replace('/acceso?next=%2Fghc-control-center%2Faula-modelo')
          return
        }
        const { data: isAdmin, error: adminError } = await supabase.rpc('ghc_is_admin')
        if (!active) return
        if (adminError || isAdmin !== true) {
          const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
          if (!aal.error && aal.data?.currentLevel !== 'aal2') {
            router.replace('/ghc-control-center/mfa')
            return
          }
          setScreen('denied')
          return
        }

        const { data: session } = await supabase.auth.getSession()
        const token = session?.session?.access_token
        if (!token) {
          router.replace('/acceso?next=%2Fghc-control-center%2Faula-modelo')
          return
        }
        const params = new URLSearchParams(window.location.search)
        const id = params.get('id') || DEMO_BATCH
        const response = await fetch('/api/academy/import/staging/aula?id=' + encodeURIComponent(id), {
          headers: { Authorization: 'Bearer ' + token },
          method: 'GET',
          cache: 'no-store'
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok || !data.ok || !data.model?.sections?.length) {
          throw new Error('No se pudo cargar el aula privada. Comprueba que el documento se ha importado como borrador.')
        }
        if (!active) return
        setModel(data.model as AulaModel)
        // The private demo progress is tied to the authenticated admin and
        // to this imported batch, never to a student or official grade.
        try {
          const progressResponse = await fetch('/api/academy/import/staging/progress?id=' + encodeURIComponent(id), {
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token },
            cache: 'no-store'
          })
          const progressData = await progressResponse.json().catch(() => ({}))
          if (!progressResponse.ok || !progressData.ok ||
              !Array.isArray(progressData.completed) || progressData.persisted !== true) {
            throw new Error('No se pudo recuperar el avance de prueba.')
          }
          if (!active) return
          setCompleted(progressData.completed)
          setProgressState('saved')
          setProgressError('')
        } catch {
          if (!active) return
          setProgressState('unavailable')
          setProgressError('El contenido puede leerse, pero el guardado del avance no está disponible.')
        }
        setScreen('ready')
      } catch (cause) {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'Error al cargar el aula de demostración.')
        setScreen('error')
      }
    }
    void load()
    return () => { active = false }
  }, [router])

  const sections = useMemo(() => model ? buildAulaUnits(model.sections) : [], [model])
  const chapters = useMemo(() => groupAulaChapters(sections), [sections])
  const totalLessons = chapters.filter(chapter => chapter.type === 'lesson').length
  const section = sections[selected]
  const activeChapter = section ? chapters.find(chapter => chapter.id === section.parentId) : null
  const activeChapterLabel = activeChapter ? chapterNavigationLabel(activeChapter) : 'Introducción'
  const activeUnitNumber = section?.unitIndex && section.unitIndex > 0
    ? ' · Apartado ' + section.unitIndex : ''

  useEffect(() => {
    if (!section) return
    setExpandedChapters(previous => previous.includes(section.parentId)
      ? previous : [...previous, section.parentId])
  }, [section?.parentId])
  const completedCount = sections.filter(unit => completed.includes(unit.id)).length
  const progress = sections.length ? Math.round(completedCount / sections.length * 100) : 0
  const assessment = useMemo(() => scoreSingleChoice(DEMO_QUIZ, answers), [answers])
  const answered = assessment.completed

  async function markCompleted() {
    if (!section || !model || savingProgress || progressState !== 'saved') return
    if (completed.includes(section.id)) {
      if (selected < sections.length - 1) chooseSection(selected + 1)
      return
    }
    setSavingProgress(true)
    setProgressError('')
    try {
      const { data: session } = await supabase.auth.getSession()
      const token = session?.session?.access_token
      if (!token) throw new Error('La sesión del administrador ha caducado.')
      const response = await fetch('/api/academy/import/staging/progress', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ id: model.id, unit_key: section.id }),
        cache: 'no-store'
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.ok || result.persisted !== true) {
        throw new Error('No se ha guardado la unidad. Vuelve a intentarlo.')
      }
      setCompleted(prev => prev.includes(section.id) ? prev : [...prev, section.id])
      if (selected < sections.length - 1) chooseSection(selected + 1)
    } catch (cause) {
      setProgressError(cause instanceof Error ? cause.message : 'No se ha guardado el avance.')
    } finally {
      setSavingProgress(false)
    }
  }

  function chooseSection(index: number) {
    if (index < 0 || index >= sections.length) return
    const navigationTop = navigationRef.current?.scrollTop ?? 0
    setSelected(index)
    setTab('learn')
    const parentId = sections[index].parentId
    setExpandedChapters(previous => previous.includes(parentId) ? previous : [...previous, parentId])
    // The independently scrolling index must not jump when the article changes.
    window.requestAnimationFrame(() => {
      lessonStartRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' })
      const nav = navigationRef.current
      if (!nav) return
      nav.scrollTop = navigationTop
      const current = nav.querySelector<HTMLElement>('[aria-current="step"]')
      if (!current) return
      const viewport = nav.getBoundingClientRect()
      const item = current.getBoundingClientRect()
      if (item.top < viewport.top) nav.scrollTop += item.top - viewport.top
      else if (item.bottom > viewport.bottom) nav.scrollTop += item.bottom - viewport.bottom
    })
  }
  function toggleChapter(id: string) {
    setExpandedChapters(previous => previous.includes(id)
      ? previous.filter(value => value !== id)
      : [...previous, id])
  }

  if (screen === 'loading') return (
    <main className={styles.loading}><p>Verificando acceso administrativo y cargando el material privado…</p></main>
  )
  if (screen === 'denied' || screen === 'error') return (
    <main className={styles.loading}>
      <h1>{screen === 'denied' ? 'Aula privada · acceso restringido' : 'Aula no disponible'}</h1>
      <p>{screen === 'denied' ? 'Solo el administrador con MFA AAL2 puede abrir este prototipo.' : error}</p>
      <a href="/ghc-control-center/importador">Volver al importador</a>
    </main>
  )
  if (!model || !section) return null

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.brand}><GHCLogo size="sm" showText tagline={false} /></div>
        <div className={styles.topRight}>
          <span className={styles.topMeta}>SPORT THROUGH SCIENCE</span>
          <span className={styles.privateTag}>MODELO PRIVADO · NO PUBLICADO</span>
          <a className={styles.back} href="/ghc-control-center/importador">Volver al importador</a>
        </div>
      </header>

      <div className={styles.breadcrumb}>
        GHC Academy <span>›</span> Nivel {model.level ?? '—'} <span>›</span> Módulo {model.module ?? '—'} <span>›</span> {activeChapterLabel}
      </div>

      <section className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>PROGRAMA PROFESIONAL DE ENTRENADOR PERSONAL</span>
          <h1>Módulo {model.module ?? '—'} <span>{model.title?.trim() || 'Contenido académico en revisión'}</span></h1>
          <p>Lectura interactiva del Word definitivo en el depósito privado, con las actividades de ejemplo separadas de las evaluaciones oficiales.</p>
        </div>
        <div className={styles.heroMetric}>
          <span>Avance de prueba guardado</span>
          <strong>{progress}%</strong>
          <div className={styles.progressTrack}><span style={{ width: progress + '%' }} /></div>
          <small>Solo en el laboratorio privado. No es una calificación académica.</small>
        </div>
      </section>

      <div className={[styles.layout, focus ? styles.focusMode : ''].join(' ')}>
        <aside className={styles.sidebar} aria-label="Capítulos y apartados de lectura">
          <div className={styles.sidebarTitle}>
            <strong>Nivel {model.level ?? '—'} · Módulo {model.module ?? '—'}</strong>
            <small>{totalLessons} lecciones del Word · {sections.length} apartados de lectura</small>
            <small>{completedCount} apartados marcados como leídos</small>
          </div>
          <nav ref={navigationRef} className={styles.navigation} aria-label="Capítulos y apartados">
            {chapters.map((chapter, chapterIndex) => {
              const expanded = expandedChapters.includes(chapter.id)
              const previousType = chapters[chapterIndex - 1]?.type
              const categoryLabel = chapter.type === 'introduction' ? 'Antes de comenzar'
                : chapter.type === 'lesson' ? 'Lecciones'
                : chapter.type === 'resources' ? 'Material complementario'
                : 'Otros apartados'
              const chapterCompleted = chapter.units.filter(item => completed.includes(item.unit.id)).length
              return (
                <div className={styles.chapterGroup} key={chapter.id}>
                  {chapter.type !== previousType && <div className={styles.navCategory}>{categoryLabel}</div>}
                  <button type="button"
                    className={[styles.chapterToggle, activeChapter?.id === chapter.id ? styles.activeChapter : ''].filter(Boolean).join(' ')}
                    aria-expanded={expanded}
                    onClick={() => toggleChapter(chapter.id)}>
                    <span className={styles.chapterToggleLabel}>
                      <small className={styles.lessonCode}>{chapterNavigationLabel(chapter)}</small>
                      <strong>{chapter.displayTitle}</strong>
                      <small>{chapterCompleted}/{chapter.units.length} apartados leídos</small>
                    </span>
                    <span className={styles.chapterChevron} aria-hidden="true">{expanded ? '−' : '+'}</span>
                  </button>
                  {expanded && <div className={styles.chapterLinks}>
                    {chapter.units.map(({unit, index}) => (
                      <button type="button" key={unit.id}
                        className={[styles.navButton, selected === index && tab === 'learn' ? styles.activeNav : ''].filter(Boolean).join(' ')}
                        onClick={() => chooseSection(index)}
                        aria-current={selected === index && tab === 'learn' ? 'step' : undefined}>
                        <span className={styles.navNumber}>{completed.includes(unit.id) ? '✓' : String(index + 1).padStart(2,'0')}</span>
                        <span className={styles.navLabel}>
                          <small>{chapterNavigationLabel(chapter)} · {unit.unitIndex === 0 ? 'introducción' : 'apartado ' + unit.unitIndex}</small>
                          <strong>{unit.title}</strong>
                        </span>
                      </button>
                    ))}
                  </div>}
                </div>
              )
            })}
          </nav>
          <div className={styles.sideNote}>Numeración tomada de los epígrafes principales del Word. Organización provisional: las lecciones todavía requieren validación académica y no están publicadas.</div>
        </aside>

        <section className={styles.main}>
          <div className={styles.toolbar}>
            <div className={styles.tabs} role="group" aria-label="Tipo de actividad">
              <button type="button" className={[styles.learnTab, tab === 'learn' ? styles.selectedTab : ''].filter(Boolean).join(' ')}
                onClick={() => setTab('learn')} aria-pressed={tab === 'learn'}>Estudiar</button>
              <button type="button" className={[styles.caseTab, tab === 'case' ? styles.selectedTab : ''].filter(Boolean).join(' ')}
                onClick={() => setTab('case')} aria-pressed={tab === 'case'}>Caso práctico</button>
              <button type="button" className={[styles.quizTab, tab === 'quiz' ? styles.selectedTab : ''].filter(Boolean).join(' ')}
                onClick={() => setTab('quiz')} aria-pressed={tab === 'quiz'}>Comprobar conocimientos</button>
            </div>
            <button type="button" className={styles.focusButton}
              onClick={() => setFocus(v => !v)} aria-pressed={focus}>
              {focus ? 'Salir de concentración' : 'Modo concentración'}
            </button>
          </div>

          {tab === 'learn' && (
            <article className={styles.lesson} ref={lessonStartRef}>
              <div className={styles.lessonHeader}>
                <div className={styles.lessonPath}>
                  <span>Nivel {model.level ?? '—'}</span>
                  <span aria-hidden="true">›</span>
                  <span>Módulo {model.module ?? '—'}</span>
                  <span aria-hidden="true">›</span>
                  <strong>{activeChapterLabel}{activeUnitNumber}</strong>
                </div>
                {activeChapter?.type === 'lesson' && (
                  <p className={styles.lessonSourceTitle}>{activeChapter.displayTitle}</p>
                )}
                <div className={styles.chapterMark}>{sectionLabel(section)} · apartado {selected + 1} de {sections.length}</div>
                <h2>{section.title}</h2>
                <p>Contenido procedente del Word original. Cada lección agrupa sus apartados; la división definitiva está pendiente de aprobación académica.</p>
              </div>
              <div className={styles.reading}>
                {resolveExploration(model.module,section.title,section.parentTitle,section.unitIndex) && <ScientificExploration key={section.id} data={resolveExploration(model.module,section.title,section.parentTitle,section.unitIndex)!}/>}
                {Number(model.module)===4 && section.title.startsWith('8.3.') && <VentilationLab key={section.id}/>}
                {section.blocks.map((block, index) => Number(model.module)===4 && section.title.startsWith('2.1.') && block.kind==='image' ? <details key={index} className={styles.sourceFigure}><summary>Ver esquema original del Word</summary><StudyBlock block={block} index={index} batchId={model.id}/></details> : <StudyBlock key={index} block={block} index={index} batchId={model.id} />)}
              </div>
              {model.video_placeholder && selected === 0 && (
                <div className={styles.videoPanel}>
                  <div className={styles.videoIcon}>▶</div>
                  <div><strong>Vídeo explicativo del módulo</strong>
                    <p>El Word contiene un guion audiovisual. El vídeo todavía no se ha producido ni incorporado.</p></div>
                  <span>PENDIENTE</span>
                </div>
              )}
              {progressError && <p role="alert" className={styles.progressError}>{progressError}</p>}
              {progressState === 'loading' && <p className={styles.progressHint}>Recuperando avance de prueba…</p>}
              <div className={styles.lessonBottom}>
                <button type="button" className={styles.secondaryButton} disabled={selected === 0}
                  onClick={() => chooseSection(selected - 1)}>Anterior</button>
                <button type="button" className={styles.primaryButton}
                  disabled={savingProgress || progressState !== 'saved'}
                  onClick={() => void markCompleted()}>
                  {savingProgress ? 'Guardando…' :
                    completed.includes(section.id) ? 'Continuar' : 'Marcar leído y continuar'}
                </button>
              </div>
            </article>
          )}

          {tab === 'case' && (
            <article className={[styles.lesson, styles.caseLesson].join(' ')}>
              <div className={styles.lessonHeader}>
                <div className={styles.chapterMark}>APLICACIÓN PROFESIONAL · CASO DE EJEMPLO</div>
                <h2>Tomar decisiones antes de prescribir</h2>
                <p>Basado en el caso profesional resuelto sobre dolor agudo incluido en el Word académico reconstruido. Esta actividad es una demostración.</p>
              </div>
              <div className={styles.caseStatement}>
                Durante un ejercicio de press, un cliente refiere dolor agudo nuevo y pierde capacidad para elevar el brazo. ¿Qué harías primero?
              </div>
              <div className={styles.caseOptions} role="group" aria-label="Selecciona una actuación">
                {[
                  'Repetir el movimiento para determinar qué estructura está lesionada.',
                  'Detener el ejercicio, aplicar el protocolo de seguridad, registrar hechos y gestionar la valoración correspondiente sin diagnosticar.',
                  'Cambiar de ejercicio y continuar si el cliente lo solicita.'
                ].map((choice, i) => (
                  <button type="button" key={choice} className={caseChoice === i ? styles.caseSelected : ''}
                    onClick={() => { setCaseChoice(i); setCaseShown(false) }} aria-pressed={caseChoice === i}>
                    <span>{String.fromCharCode(65 + i)}</span>{choice}
                  </button>
                ))}
              </div>
              <button type="button" disabled={caseChoice === null} className={styles.primaryButton}
                onClick={() => setCaseShown(true)}>Comprobar decisión</button>
              {caseShown && (
                <div className={styles.feedback} role="status">
                  <strong>{caseChoice === 1 ? 'Decisión alineada con el protocolo.' : 'Revisa la decisión antes de continuar.'}</strong>
                  <p>El caso original propone detener el ejercicio, valorar la urgencia según protocolo, no diagnosticar, registrar los hechos y solicitar valoración antes de reintroducir las tareas relevantes.</p>
                </div>
              )}
            </article>
          )}

          {tab === 'quiz' && (
            <article className={[styles.lesson, styles.quizLesson].join(' ')}>
              <div className={styles.lessonHeader}>
                <div className={styles.chapterMark}>PRUEBA DEMOSTRATIVA · NO ES EL EXAMEN OFICIAL</div>
                <h2>Comprueba lo que has comprendido</h2>
                <p>Tres preguntas ilustrativas. Se muestra el criterio de aprobado del 80 % de GHC, pero esta actividad no registra notas ni desbloquea módulos. Los exámenes oficiales y sus respuestas siguen reservados.</p>
              </div>
              <div className={styles.quizQuestions}>
                {DEMO_QUIZ.map((item, questionIndex) => (
                  <fieldset className={styles.question} key={item.question}>
                    <legend><span>0{questionIndex + 1}</span>{item.question}</legend>
                    {item.choices.map((choice, optionIndex) => (
                      <label className={[styles.quizOption, answers[questionIndex] === optionIndex ? styles.quizChosen : ''].filter(Boolean).join(' ')} key={choice}>
                        <input type="radio" name={'demo-' + questionIndex} checked={answers[questionIndex] === optionIndex}
                          disabled={graded}
                          onChange={() => setAnswers(prev => ({ ...prev, [questionIndex]: optionIndex }))} />
                        <span>{choice}</span>
                      </label>
                    ))}
                    {graded && (
                      <div className={styles.answerNote} role="status">
                        <strong>{answers[questionIndex] === item.answer ? 'Correcto' : 'A revisar'}</strong>
                        <p>{item.feedback}</p>
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              <div className={styles.quizFooter}>
                {!graded ? (
                  <button type="button" className={styles.primaryButton} disabled={!answered}
                    onClick={() => setGraded(true)}>Corregir actividad demostrativa</button>
                ) : (
                  <>
                    <p role="status">
                      <strong>{assessment.correct} / {assessment.total} · {assessment.percentage}%</strong>
                      {assessment.passed
                        ? ` Simulación superada (mínimo ${GHC_PASS_PERCENT}%).`
                        : ` Simulación no superada (mínimo ${GHC_PASS_PERCENT}%).`}
                      {' '}No genera nota oficial ni desbloquea módulos.
                    </p>
                    <button type="button" className={styles.secondaryButton}
                      onClick={() => { setAnswers({}); setGraded(false) }}>Repetir actividad</button>
                  </>
                )}
              </div>
            </article>
          )}
        </section>
      </div>

      <footer className={styles.footer}>
        <span>GHC ACADEMY · SPORT THROUGH SCIENCE</span>
        <p>Prototipo de aula privada. El progreso de lectura se guarda solo en la cuenta administradora de pruebas; no hay matrículas, pagos, notas oficiales ni publicaciones.</p>
        <span>Origen en revisión: {model.source_name}</span>
      </footer>
    </main>
  )
}
