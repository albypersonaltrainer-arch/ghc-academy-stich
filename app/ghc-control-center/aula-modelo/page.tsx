'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@supabase/supabase-js'
import GHCLogo from '../../components/GHCLogo'
import { DEMO_QUIZ } from '../../../lib/academy/aula-model-types'
import type { AulaBlock, AulaModel, AulaSection } from '../../../lib/academy/aula-model-types'
import { buildAulaUnits, groupAulaChapters, chapterNavigationLabel } from '../../../lib/academy/aula-units'
import { GHC_PASS_PERCENT, scoreSingleChoice } from '../../../lib/academy/assessment-policy'
import { levelOneVisualMaps, type VisualLessonMap } from '../../../lib/academy/level-one-visual-maps'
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


type VisualAsset = {file:string;src:string;alt:string;credit:string;licence:string;licenceUrl:string;labels?:string[]}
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


// Level 1 supplemental, non-official formative activities; original Word remains unchanged.
Object.assign(scienceMedia, {
  "planes": {
    "file": "Human_anatomy_planes-ES.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/d/d8/Human_anatomy_planes-ES.png",
    "alt": "Planos anatómicos del cuerpo humano",
    "credit": "YassineMrabet; versión española Mario modesto",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "bones": {
    "file": "Blausen_0229_ClassificationofBones.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/7/77/Blausen_0229_ClassificationofBones.png",
    "alt": "Clasificación de huesos según su forma",
    "credit": "BruceBlaus / Blausen Medical",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "joint": {
    "file": "Synovial_Joint.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/1/15/Synovial_Joint.png",
    "alt": "Corte de una articulación sinovial",
    "credit": "BruceBlaus",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "spine": {
    "file": "Human_vertebral_column.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/55/Human_vertebral_column.png",
    "alt": "Columna vertebral y regiones anatómicas",
    "credit": "BruceBlaus / Blausen Medical",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "knee": {
    "file": "Blausen_0597_KneeAnatomy_Side-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/3/3b/Blausen_0597_KneeAnatomy_Side-es.png",
    "alt": "Anatomía lateral de la rodilla",
    "credit": "BruceBlaus; versión de Senda1234",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "hip": {
    "file": "Blausen_0488_HipAnatomy.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/0/00/Blausen_0488_HipAnatomy.png",
    "alt": "Articulación de la cadera",
    "credit": "BruceBlaus / Blausen Medical",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "foot": {
    "file": "Blausen_0411_FootAnatomy.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/b/bd/Blausen_0411_FootAnatomy.png",
    "alt": "Anatomía ósea del pie",
    "credit": "BruceBlaus / Blausen Medical; recorte existente Doc James",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "shoulder": {
    "file": "Blausen_0797_ShoulderJoint.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/e/e3/Blausen_0797_ShoulderJoint.png",
    "alt": "Articulación del hombro",
    "credit": "BruceBlaus / Blausen Medical",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "muscle": {
    "file": "Blausen_0801_SkeletalMuscle_esp.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/4/4d/Blausen_0801_SkeletalMuscle_esp.png",
    "alt": "Organización de la fibra muscular esquelética",
    "credit": "BruceBlaus; versión española Posible2006",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "sarcomere": {
    "file": "Sarcomere_esp.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/9/91/Sarcomere_esp.png",
    "alt": "Sarcómero, miofibrilla y filamentos",
    "credit": "Marek M; versión española Posible2006",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "neuron": {
    "file": "Blausen_0657_MultipolarNeuron.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/1/10/Blausen_0657_MultipolarNeuron.png",
    "alt": "Neurona multipolar",
    "credit": "BruceBlaus; versión existente CFCF",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "abdomen": {
    "file": "1112_Muscles_of_the_Abdomen.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/50/1112_Muscles_of_the_Abdomen.jpg",
    "alt": "Capas de la musculatura abdominal",
    "credit": "OpenStax (archivo de 2016)",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "myocardium": {
    "file": "Heart_myocardium_diagram.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/d/d5/Heart_myocardium_diagram.jpg",
    "alt": "Músculo cardíaco y arterias coronarias",
    "credit": "Patrick J. Lynch, ilustrador médico; C. Carl Jaffe, MD",
    "licence": "CC BY 2.5",
    "licenceUrl": "https://creativecommons.org/licenses/by/2.5/"
  },
  "coronaries": {
    "file": "Blausen_0261_CoronaryVessels_Posterior-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/8/83/Blausen_0261_CoronaryVessels_Posterior-es.png",
    "alt": "Vista posterior de los vasos coronarios",
    "credit": "BruceBlaus; traducción Ortisa",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "endocrine": {
    "file": "Blausen_0345_EndocrineSystem_Female2.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/d/d6/Blausen_0345_EndocrineSystem_Female2.png",
    "alt": "Glándulas del sistema endocrino",
    "credit": "BruceBlaus / Blausen Medical",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "krebs": {
    "file": "Krebs_cycle.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/4/43/Krebs_cycle.png",
    "alt": "Diagrama bioquímico del ciclo del ácido cítrico",
    "credit": "Mplanine",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "squat": {
    "file": "Squatting.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/8/84/Squatting.jpg",
    "alt": "Ejemplo de sentadilla como tarea funcional",
    "credit": "Tokorozawa Namiki, Kozo Nakamura (2016)",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "food": {
    "file": "Healthy_food.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/54/Healthy_food.jpg",
    "alt": "Fotografía de alimentos: pescado, verduras, fruta y pan",
    "credit": "National Cancer Institute, imagen 2235; fotógrafo desconocido",
    "licence": "Dominio público",
    "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "pressure": {
    "file": "Blood_pressure_testing.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/e/ee/Blood_pressure_testing.jpg",
    "alt": "Ejemplo de tensiómetro electrónico",
    "credit": "Idhren",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "aed": {
    "file": "AED_-_automatic_externial_defibrillator.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/2/23/AED_-_automatic_externial_defibrillator.jpg",
    "alt": "Desfibrilador externo automático en un lugar público",
    "credit": "Naturpuur",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  }
})
const levelOneBatches = new Set(["7de72c9d-27f1-46a0-b739-1a51950c9c28","55713439-0d2c-49c6-9f98-2e030ea7f39a","ce2d6757-28b1-4bc8-baa4-81b886d2ef35","aba892fd-022c-4f01-a715-0c1de0139ec2","336bc893-3b69-4971-a6a9-e8754b7d60f5","e48b95c4-105f-4eef-9b0f-5e53402120d2","c4ff1be2-f413-4031-a795-f86bda91316c","c4bd58b4-5f1a-49a6-b571-2f23ddb252f3","1a5a5fc3-d2f4-45d9-a1b8-fe9e2d3fff05","2b794905-1025-4424-add3-f0fd16c5ad93"])
const levelOneLabs: Record<string,Exploration> = {
  "1:4": {
    "title": "Decide dentro de tu competencia",
    "assets": [],
    "steps": [
      [
        "Cliente sin síntomas",
        "Una práctica conocida puede enseñarse y adaptarse dentro de la formación del profesional."
      ],
      [
        "Situación clínica",
        "Una recuperación posquirúrgica requiere coordinación y límites claros."
      ]
    ],
    "question": "¿Cómo actuar ante una petición de diagnóstico?",
    "options": [
      "Emitir un diagnóstico",
      "Explicar el límite y facilitar valoración sanitaria",
      "Probar hasta reproducir síntomas"
    ],
    "correct": 1,
    "feedback": "El entrenamiento no sustituye la evaluación clínica."
  },
  "1:6": {
    "title": "Decisiones éticas en el gimnasio",
    "assets": [],
    "steps": [
      [
        "Interés comercial",
        "Comprueba si la recomendación responde al objetivo del cliente o a una comisión."
      ],
      [
        "Transparencia",
        "Explica alternativas y conflictos de interés antes de decidir."
      ]
    ],
    "question": "¿Qué debe prevalecer?",
    "options": [
      "La comisión",
      "La venta más rápida",
      "El interés y la seguridad del cliente"
    ],
    "correct": 2,
    "feedback": "El beneficio comercial nunca justifica una recomendación innecesaria."
  },
  "1:9": {
    "title": "Adherencia: escuchar antes de ajustar",
    "assets": [],
    "steps": [
      [
        "Escucha",
        "Pregunta qué impide sostener el programa."
      ],
      [
        "Acuerdo",
        "Selecciona un cambio viable y comprueba su ejecución."
      ]
    ],
    "question": "Si el cliente no cumple una rutina, ¿qué haces primero?",
    "options": [
      "Explorar barreras",
      "Duplicar la carga",
      "Culparle"
    ],
    "correct": 0,
    "feedback": "Comprender las barreras permite adaptar el plan sin atribuir intenciones."
  },
  "2:2.3": {
    "title": "Explora los planos del movimiento",
    "assets": [
      "planes"
    ],
    "steps": [
      [
        "Sagital",
        "Flexión y extensión se describen principalmente en este plano."
      ],
      [
        "Frontal y transversal",
        "Abducción y aducción: frontal; rotación axial: transversal."
      ]
    ],
    "question": "¿En qué plano se describe principalmente la flexión de rodilla?",
    "options": [
      "Frontal",
      "Sagital",
      "Transversal"
    ],
    "correct": 1,
    "feedback": "La flexión y extensión se describen respecto al plano sagital."
  },
  "2:3": {
    "title": "El hueso como estructura viva",
    "assets": [
      "bones"
    ],
    "steps": [
      [
        "Forma",
        "Compara huesos largos, cortos, planos e irregulares."
      ],
      [
        "Función",
        "Relaciona forma, soporte y transmisión de fuerza; el tejido responde a cargas."
      ]
    ],
    "question": "¿El hueso adulto es un material inerte?",
    "options": [
      "Sí",
      "Solo durante el ejercicio",
      "No, es tejido vivo"
    ],
    "correct": 2,
    "feedback": "El tejido óseo se remodela en respuesta a factores mecánicos y biológicos."
  },
  "2:5.2": {
    "title": "Dentro de una articulación sinovial",
    "assets": [
      "joint"
    ],
    "steps": [
      [
        "Superficies",
        "El cartílago recubre superficies articulares y facilita la transmisión de cargas."
      ],
      [
        "Cápsula y cavidad",
        "La cápsula delimita una cavidad con líquido sinovial."
      ]
    ],
    "question": "¿Qué facilita el deslizamiento articular?",
    "options": [
      "Cartílago y líquido sinovial",
      "Únicamente el músculo",
      "La ausencia de movimiento"
    ],
    "correct": 0,
    "feedback": "Cartílago y líquido sinovial contribuyen a un contacto con baja fricción."
  },
  "2:9": {
    "title": "Recorre la columna",
    "assets": [
      "spine"
    ],
    "steps": [
      [
        "Regiones",
        "Localiza la cervical, torácica, lumbar y sacra."
      ],
      [
        "Función",
        "Relaciona soporte, movilidad y protección neural; las curvas varían entre personas."
      ]
    ],
    "question": "¿Una única postura demuestra ausencia de dolor?",
    "options": [
      "Sí",
      "No",
      "Solo de pie"
    ],
    "correct": 1,
    "feedback": "La anatomía y la postura aislada no permiten diagnosticar dolor."
  },
  "2:10": {
    "title": "Hombro: movilidad y control",
    "assets": [
      "shoulder"
    ],
    "steps": [
      [
        "Glenohumeral",
        "Identifica la cabeza humeral y la cavidad glenoidea."
      ],
      [
        "Control",
        "El movimiento depende también de la escápula y la coordinación muscular."
      ]
    ],
    "question": "¿El hombro funciona de forma aislada de la escápula?",
    "options": [
      "Sí",
      "Solo con carga",
      "No"
    ],
    "correct": 2,
    "feedback": "La coordinación entre las estructuras del complejo del hombro contribuye al movimiento."
  },
  "2:12": {
    "title": "Explora la cadera",
    "assets": [
      "hip"
    ],
    "steps": [
      [
        "Articulación",
        "Localiza cabeza femoral y acetábulo."
      ],
      [
        "Movimiento",
        "Relaciona flexión, extensión y rotaciones con la forma articular."
      ]
    ],
    "question": "¿Todos deben alcanzar la misma profundidad de sentadilla?",
    "options": [
      "No",
      "Sí",
      "Solo los mayores"
    ],
    "correct": 0,
    "feedback": "La variante se selecciona según anatomía, capacidad, objetivo y tolerancia."
  },
  "2:13": {
    "title": "Anatomía de la rodilla",
    "assets": [
      "knee"
    ],
    "steps": [
      [
        "Meniscos",
        "Observa la relación entre fémur, tibia y estructuras meniscales."
      ],
      [
        "Rótula",
        "La rótula participa en la transmisión de fuerza del aparato extensor."
      ]
    ],
    "question": "¿La rodilla es una bisagra estrictamente pura?",
    "options": [
      "Sí",
      "No",
      "Solo en reposo"
    ],
    "correct": 1,
    "feedback": "Su movimiento incluye rodamiento, deslizamiento y rotación."
  },
  "2:14": {
    "title": "Tobillo y pie: soporte y movimiento",
    "assets": [
      "foot"
    ],
    "steps": [
      [
        "Retropié",
        "Identifica calcáneo y astrágalo."
      ],
      [
        "Mediopié y antepié",
        "Observa la organización que permite adaptar el apoyo a diferentes tareas."
      ]
    ],
    "question": "¿Una variación de apoyo implica automáticamente lesión?",
    "options": [
      "Sí",
      "Siempre con pronación",
      "No"
    ],
    "correct": 2,
    "feedback": "La interpretación requiere contexto, síntomas y función."
  },
  "3:1": {
    "title": "Del músculo a la función",
    "assets": [
      "muscle"
    ],
    "steps": [
      [
        "Órgano",
        "El músculo integra tejido contráctil, nervios, vasos y tejido conjuntivo."
      ],
      [
        "Transmisión",
        "La tensión se transmite a través de tejidos conjuntivos hacia las inserciones."
      ]
    ],
    "question": "¿La fuerza depende exclusivamente de la fibra contráctil?",
    "options": [
      "No",
      "Sí",
      "Solo de su longitud"
    ],
    "correct": 0,
    "feedback": "La capacidad neural, la arquitectura y las condiciones mecánicas también influyen."
  },
  "3:2.2": {
    "title": "La fibra muscular por dentro",
    "assets": [
      "muscle"
    ],
    "steps": [
      [
        "Fibras",
        "Las fibras son células musculares que contienen miofibrillas."
      ],
      [
        "Miofibrillas",
        "Las unidades contráctiles se repiten en serie."
      ]
    ],
    "question": "¿Qué contienen las miofibrillas?",
    "options": [
      "Alvéolos",
      "Sarcómeros",
      "Meniscos"
    ],
    "correct": 1,
    "feedback": "Los sarcómeros constituyen unidades repetidas de las miofibrillas."
  },
  "3:2.3": {
    "title": "Explora un sarcómero",
    "assets": [
      "sarcomere"
    ],
    "steps": [
      [
        "Límites",
        "Localiza los discos Z que delimitan el sarcómero."
      ],
      [
        "Filamentos",
        "Actina y miosina se deslizan entre sí; no se acortan como moléculas."
      ]
    ],
    "question": "¿Qué cambia durante el acortamiento del sarcómero?",
    "options": [
      "El tamaño de cada filamento",
      "La desaparición de actina",
      "El solapamiento de los filamentos"
    ],
    "correct": 2,
    "feedback": "El deslizamiento modifica el solapamiento y la longitud de la unidad."
  },
  "3:3": {
    "title": "De la señal a la tensión",
    "assets": [
      "neuron",
      "muscle"
    ],
    "steps": [
      [
        "Señal",
        "La motoneurona transmite una señal al músculo."
      ],
      [
        "Contracción",
        "El calcio permite la interacción contráctil y el ATP participa en el ciclo de puentes cruzados."
      ]
    ],
    "question": "¿El ATP interviene solo cuando acaba la contracción?",
    "options": [
      "No",
      "Sí",
      "Solo en ejercicio aeróbico"
    ],
    "correct": 0,
    "feedback": "El ATP interviene en la función contráctil y en la recuperación de gradientes."
  },
  "3:10": {
    "title": "Capas musculares del tronco",
    "assets": [
      "abdomen"
    ],
    "steps": [
      [
        "Superficial",
        "Identifica recto abdominal y oblicuo externo."
      ],
      [
        "Profunda",
        "Observa las capas internas y su orientación; las funciones se coordinan."
      ]
    ],
    "question": "¿Un músculo trabaja siempre aislado del resto?",
    "options": [
      "Sí",
      "No",
      "Solo con carga ligera"
    ],
    "correct": 1,
    "feedback": "Los movimientos del tronco requieren coordinación de varios tejidos y músculos."
  },
  "3:11": {
    "title": "Anatomía del complejo escapulohumeral",
    "assets": [
      "shoulder"
    ],
    "steps": [
      [
        "Estructura",
        "Distingue húmero y escápula."
      ],
      [
        "Tarea",
        "Relaciona la coordinación articular con el empuje y la tracción."
      ]
    ],
    "question": "¿La elección de ejercicio depende solo del nombre de un músculo?",
    "options": [
      "Sí",
      "Solo en máquinas",
      "No"
    ],
    "correct": 2,
    "feedback": "La tarea, el objetivo, la mecánica y la tolerancia también importan."
  },
  "3:12": {
    "title": "Pelvis y extremidad inferior",
    "assets": [
      "hip",
      "knee"
    ],
    "steps": [
      [
        "Cadera",
        "Identifica la articulación proximal que transmite fuerzas."
      ],
      [
        "Rodilla",
        "Relaciona el aparato extensor con las tareas de descenso y ascenso."
      ]
    ],
    "question": "¿Una sentadilla depende de una sola articulación?",
    "options": [
      "No",
      "Sí",
      "Solo de la rodilla"
    ],
    "correct": 0,
    "feedback": "Cadera, rodilla, tobillo y tronco participan según la tarea."
  },
  "4:2.2": {
    "title": "Miocardio y circulación coronaria",
    "assets": [
      "myocardium",
      "coronaries"
    ],
    "steps": [
      [
        "Miocardio",
        "Observa el tejido muscular de la pared cardíaca; genera la fuerza de bombeo."
      ],
      [
        "Coronarias",
        "Localiza los vasos que suministran sangre al propio corazón. No son las cavidades por las que circula la sangre sistémica."
      ]
    ],
    "question": "¿Qué vasos suministran sangre al miocardio?",
    "options": [
      "Venas cavas",
      "Arterias coronarias",
      "Arterias pulmonares"
    ],
    "correct": 1,
    "feedback": "La circulación coronaria irriga el músculo cardíaco."
  },
  "4:7": {
    "title": "Presión arterial: el procedimiento importa",
    "assets": [
      "pressure"
    ],
    "steps": [
      [
        "Preparación",
        "Emplea un dispositivo validado y un manguito apropiado."
      ],
      [
        "Estandarización",
        "Repite la medición en condiciones comparables; una cifra aislada no constituye diagnóstico."
      ]
    ],
    "question": "¿Qué mejora la comparabilidad?",
    "options": [
      "Medir justo tras correr",
      "Cambiar de brazo cada vez sin registrarlo",
      "Mantener condiciones y procedimiento"
    ],
    "correct": 2,
    "feedback": "El contexto de medición modifica el resultado."
  },
  "5:2": {
    "title": "Mapa del sistema endocrino",
    "assets": [
      "endocrine"
    ],
    "steps": [
      [
        "Órganos",
        "Identifica hipófisis, tiroides, suprarrenales y páncreas."
      ],
      [
        "Señales",
        "Las hormonas actúan sobre tejidos con receptores; su función depende del contexto."
      ]
    ],
    "question": "¿Todas las hormonas son producidas por una sola glándula?",
    "options": [
      "No",
      "Sí",
      "Solo durante el ejercicio"
    ],
    "correct": 0,
    "feedback": "El sistema endocrino es una red de órganos y tejidos."
  },
  "5:7": {
    "title": "Regulación de la glucosa",
    "assets": [
      "endocrine"
    ],
    "steps": [
      [
        "Insulina",
        "Favorece el uso y almacenamiento de glucosa en determinados tejidos."
      ],
      [
        "Glucagón y ejercicio",
        "El glucagón favorece la producción hepática de glucosa; la contracción también modula su captación."
      ]
    ],
    "question": "¿La contracción muscular puede favorecer la captación de glucosa?",
    "options": [
      "No",
      "Sí",
      "Solo si no hay insulina"
    ],
    "correct": 1,
    "feedback": "La contracción activa mecanismos de captación adicionales a la señal de insulina."
  },
  "5:9": {
    "title": "Explora una neurona",
    "assets": [
      "neuron"
    ],
    "steps": [
      [
        "Recepción",
        "Las dendritas reciben señales."
      ],
      [
        "Transmisión",
        "El axón conduce potenciales de acción hacia otras células."
      ]
    ],
    "question": "¿Qué estructura conduce el impulso a distancia?",
    "options": [
      "El núcleo únicamente",
      "El tejido óseo",
      "El axón"
    ],
    "correct": 2,
    "feedback": "El axón transmite señales eléctricas a otras células."
  },
  "5:11.3": {
    "title": "Metabolismo oxidativo: ciclo de Krebs",
    "assets": [
      "krebs"
    ],
    "steps": [
      [
        "Entrada",
        "El acetil-CoA aporta carbonos al ciclo."
      ],
      [
        "Transporte de electrones",
        "Se producen equivalentes reductores como NADH y FADH₂; la cadena respiratoria utiliza sus electrones."
      ]
    ],
    "question": "¿El ciclo de Krebs funciona como una máquina separada del resto del metabolismo?",
    "options": [
      "No",
      "Sí",
      "Solo al correr"
    ],
    "correct": 0,
    "feedback": "Es una ruta integrada; no representa un sistema energético exclusivo."
  },
  "6:3": {
    "title": "Compara trabajo externo y respuesta interna",
    "assets": [],
    "steps": [
      [
        "Trabajo",
        "Dos personas pueden completar las mismas repeticiones y carga."
      ],
      [
        "Respuesta",
        "El esfuerzo percibido y la recuperación pueden ser distintos."
      ]
    ],
    "question": "¿Una misma carga externa produce siempre la misma respuesta?",
    "options": [
      "Sí",
      "No",
      "Solo en máquinas"
    ],
    "correct": 1,
    "feedback": "La respuesta depende de la persona y las condiciones."
  },
  "6:5": {
    "title": "Progresar sin perseguir números",
    "assets": [],
    "steps": [
      [
        "Más carga",
        "Es una posibilidad cuando la ejecución y tolerancia son adecuadas."
      ],
      [
        "Misma carga",
        "Un mejor control o más repeticiones con igual esfuerzo también aportan información."
      ]
    ],
    "question": "¿Es obligatorio aumentar peso en cada sesión?",
    "options": [
      "Sí",
      "Solo semanalmente",
      "No"
    ],
    "correct": 2,
    "feedback": "La progresión no equivale a aumentar carga de manera automática."
  },
  "6:11": {
    "title": "Repeticiones en reserva y técnica",
    "assets": [],
    "steps": [
      [
        "RIR",
        "Estima cuántas repeticiones adicionales serían posibles con el criterio de ejecución."
      ],
      [
        "Fallo técnico",
        "Si solo puedes continuar alterando el criterio, la tarea ya no es equivalente."
      ]
    ],
    "question": "¿Qué significa RIR 2?",
    "options": [
      "Se estiman dos repeticiones adicionales posibles",
      "Quedan dos minutos",
      "Dos series falladas"
    ],
    "correct": 0,
    "feedback": "RIR es una estimación de repeticiones en reserva, no una medición exacta."
  },
  "6:12": {
    "title": "Autorregulación: decide según la respuesta",
    "assets": [],
    "steps": [
      [
        "Plan",
        "Conserva el propósito de la sesión."
      ],
      [
        "Ajuste",
        "Si la capacidad del día cambia, modifica dosis o variante y registra el motivo."
      ]
    ],
    "question": "¿Qué harías si una carga habitual resulta inesperadamente exigente?",
    "options": [
      "Subirla",
      "Reevaluar y ajustar",
      "Ignorarlo"
    ],
    "correct": 1,
    "feedback": "La planificación orienta; la respuesta real informa el ajuste."
  },
  "7:12": {
    "title": "Alimentos reales y contexto",
    "assets": [
      "food"
    ],
    "steps": [
      [
        "Variedad",
        "Observa fuentes alimentarias con distintas combinaciones de nutrientes."
      ],
      [
        "Decisión",
        "El valor de una comida depende de la dieta global, el contexto y las necesidades."
      ]
    ],
    "question": "¿Una fotografía de comida permite prescribir una dieta individual?",
    "options": [
      "Sí",
      "Solo si es comida real",
      "No"
    ],
    "correct": 2,
    "feedback": "Una fotografía no sustituye evaluación nutricional ni permite cuantificar necesidades."
  },
  "7:13": {
    "title": "Hidratación: observa el contexto",
    "assets": [],
    "steps": [
      [
        "Ambiente",
        "Calor, duración y sudoración cambian la necesidad."
      ],
      [
        "Seguimiento",
        "Evita aplicar una cantidad universal de líquidos; consulta cuando existan condiciones clínicas."
      ]
    ],
    "question": "¿Todas las personas necesitan exactamente la misma cantidad de agua?",
    "options": [
      "No",
      "Sí",
      "Solo quienes entrenan"
    ],
    "correct": 0,
    "feedback": "La necesidad depende de múltiples variables."
  },
  "8:5": {
    "title": "Cribado antes de aumentar intensidad",
    "assets": [],
    "steps": [
      [
        "Información",
        "Considera actividad habitual, enfermedad conocida, síntomas e intensidad prevista."
      ],
      [
        "Decisión",
        "Ante síntomas relevantes no atribuyas un diagnóstico: sigue el protocolo de seguridad."
      ]
    ],
    "question": "¿La edad aislada determina automáticamente una derivación?",
    "options": [
      "Sí",
      "No",
      "Solo por encima de 40"
    ],
    "correct": 1,
    "feedback": "El contexto y los síntomas son esenciales para decidir."
  },
  "8:6": {
    "title": "Estandariza la medición de reposo",
    "assets": [
      "pressure"
    ],
    "steps": [
      [
        "Preparación",
        "Usa un manguito adecuado, reposo y postura comparable."
      ],
      [
        "Registro",
        "Anota condiciones y repite cuando el resultado sea inesperado."
      ]
    ],
    "question": "¿Una única medida inesperada establece un diagnóstico?",
    "options": [
      "Sí",
      "Siempre con aparato electrónico",
      "No"
    ],
    "correct": 2,
    "feedback": "Las mediciones aisladas no sustituyen confirmación clínica."
  },
  "9:3": {
    "title": "Reconoce una familia de movimiento",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Observación",
        "Identifica la tarea de descender y volver a elevar el cuerpo."
      ],
      [
        "Variación",
        "La altura, el apoyo y la carga se ajustan según objetivo y capacidad."
      ]
    ],
    "question": "¿La sentadilla pertenece a una familia de tareas de cambio de nivel?",
    "options": [
      "Sí",
      "No",
      "Solo con barra"
    ],
    "correct": 0,
    "feedback": "Los patrones son categorías útiles, no reglas anatómicas universales."
  },
  "9:8.1": {
    "title": "Analiza una sentadilla real",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Descenso",
        "Observa cómo se coordinan las articulaciones y el equilibrio."
      ],
      [
        "Ascenso",
        "Valora control, tolerancia y objetivo, no una forma idéntica para todos."
      ]
    ],
    "question": "¿Debemos forzar la misma profundidad a todos?",
    "options": [
      "Sí",
      "No",
      "Solo sin peso"
    ],
    "correct": 1,
    "feedback": "El rango se selecciona y progresa según la persona."
  },
  "9:14": {
    "title": "Enséñale a aprender, no a imitar",
    "assets": [],
    "steps": [
      [
        "Demostración",
        "Muestra el objetivo de la tarea de manera comprensible."
      ],
      [
        "Retroalimentación",
        "Permite practicar y aporta una consigna útil sin saturar de correcciones."
      ]
    ],
    "question": "¿Qué ayuda a desarrollar autonomía?",
    "options": [
      "Corregir cada detalle a la vez",
      "Evitar toda práctica",
      "Practicar con feedback adecuado"
    ],
    "correct": 2,
    "feedback": "La práctica y el feedback se adaptan al aprendizaje de la persona."
  },
  "9:17": {
    "title": "Selecciona por resultado",
    "assets": [],
    "steps": [
      [
        "Objetivo",
        "Define primero qué capacidad se quiere desarrollar."
      ],
      [
        "Viabilidad",
        "Compara variantes según tolerancia, dosis, equipo y aprendizaje."
      ]
    ],
    "question": "¿Qué hace que una variante sea adecuada?",
    "options": [
      "Que se ajuste al objetivo y a la persona",
      "Que sea la más difícil",
      "Que esté de moda"
    ],
    "correct": 0,
    "feedback": "El nombre o espectacularidad del ejercicio no garantizan su pertinencia."
  },
  "10:2": {
    "title": "Identifica peligro y control",
    "assets": [],
    "steps": [
      [
        "Peligro",
        "Un suelo mojado es una fuente potencial de daño."
      ],
      [
        "Control",
        "Retira o señaliza el peligro antes de iniciar la actividad."
      ]
    ],
    "question": "¿Cuál es un control preventivo?",
    "options": [
      "Ignorar el suelo",
      "Eliminar o aislar el peligro",
      "Aumentar la carga"
    ],
    "correct": 1,
    "feedback": "La prevención actúa antes de que ocurra el daño."
  },
  "10:4": {
    "title": "Ensaya un plan de emergencias",
    "assets": [
      "aed"
    ],
    "steps": [
      [
        "Localización",
        "Identifica la dirección, accesos, teléfono de emergencia y ubicación del DEA."
      ],
      [
        "Responsabilidades",
        "Acuerda quién alerta y quién facilita el acceso. La práctica acreditada es indispensable."
      ]
    ],
    "question": "¿Cuándo deben asignarse las responsabilidades?",
    "options": [
      "Durante la emergencia",
      "Tras finalizar la sesión",
      "Antes de que ocurra"
    ],
    "correct": 2,
    "feedback": "Un plan preparado reduce improvisación."
  },
  "10:7": {
    "title": "Reconoce el DEA",
    "assets": [
      "aed"
    ],
    "steps": [
      [
        "Identificación",
        "El desfibrilador debe localizarse antes de una emergencia."
      ],
      [
        "Formación",
        "Sigue protocolos vigentes y la voz del dispositivo; este recurso no sustituye formación acreditada."
      ]
    ],
    "question": "¿Debe practicarse soporte vital básico antes de una emergencia?",
    "options": [
      "Sí, mediante formación acreditada",
      "No",
      "Solo después de usar un DEA"
    ],
    "correct": 0,
    "feedback": "La competencia práctica requiere formación y actualización."
  },
  "10:14": {
    "title": "Protege la información del cliente",
    "assets": [],
    "steps": [
      [
        "Minimización",
        "Recoge solo los datos necesarios para la finalidad definida."
      ],
      [
        "Acceso",
        "Limita quién puede consultar registros e información sensible."
      ]
    ],
    "question": "¿Conviene almacenar datos de salud por si acaso?",
    "options": [
      "Sí",
      "No",
      "Solo si son fotografías"
    ],
    "correct": 1,
    "feedback": "Minimizar y proteger datos reduce exposición y respeta privacidad."
  }
}


Object.assign(scienceMedia, {
  "elbow": {
    "file": "En-elbow_joint.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/1/18/En-elbow_joint.svg",
    "alt": "Lámina anatómica de la articulación del codo",
    "credit": "Henry Vandyke Carter, Gray's Anatomy (1918)",
    "licence": "Dominio público",
    "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/"
  },
  "gluteal": {
    "file": "1132_Gluteal_Region_Muscles_that_Move_the_Femur.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/5b/1132_Gluteal_Region_Muscles_that_Move_the_Femur.jpg",
    "alt": "Musculatura glútea y músculos que mueven el fémur",
    "credit": "OpenStax (archivo de 2016)",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "lowerLeg": {
    "file": "1123_Muscles_of_the_Leg_that_Move_the_Foot_and_Toes.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/4/47/1123_Muscles_of_the_Leg_that_Move_the_Foot_and_Toes.jpg",
    "alt": "Compartimentos musculares de la pierna",
    "credit": "OpenStax (archivo de 2016)",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "mito": {
    "file": "Blausen_0644_Mitochondria-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/4/44/Blausen_0644_Mitochondria-es.png",
    "alt": "Mitocondria y sus estructuras, con rótulos en español",
    "credit": "BruceBlaus; traducción Katherine Valencia",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "conduction": {
    "file": "Blausen_0338_ElectricalConductionSystem.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/3/3a/Blausen_0338_ElectricalConductionSystem.png",
    "alt": "Sistema de conducción eléctrica del corazón",
    "credit": "Blausen Medical Communications, Inc.",
    "licence": "CC BY 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/3.0/"
  },
  "lunge": {
    "file": "Lunge_example.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/58/Lunge_example.jpg",
    "alt": "Ejemplo de zancada",
    "credit": "BromL",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "row": {
    "file": "Woman_in_a_gym_doing_bodyweight_rows.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/0/09/Woman_in_a_gym_doing_bodyweight_rows.jpg",
    "alt": "Tracción horizontal con el peso corporal",
    "credit": "Shixart1985",
    "licence": "CC BY 2.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/2.0/"
  },
  "deadlift": {
    "file": "Deadlift.JPG",
    "src": "https://upload.wikimedia.org/wikipedia/commons/f/f4/Deadlift.JPG",
    "alt": "Ejemplo de levantamiento desde el suelo en competición de fuerza",
    "credit": "Artur Andrzej",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "pushup": {
    "file": "Push-up_session.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/4/4a/Push-up_session.jpg",
    "alt": "Sesión de flexiones de brazos",
    "credit": "Adewuyi Israel",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  }
})
Object.assign(levelOneLabs, {
  "1:2": {
    "title": "Distingue servicio, objetivo y método",
    "assets": [],
    "steps": [
      [
        "Objetivo",
        "Mejorar fuerza y capacidad de una persona exige identificar sus necesidades."
      ],
      [
        "Método",
        "La elección de tareas y dosis depende de la evaluación, no de una rutina predeterminada."
      ]
    ],
    "question": "¿Qué diferencia un programa individualizado de una sesión individual?",
    "options": [
      "El proceso de decisión adaptado a la persona",
      "La duración de la sesión",
      "Que se utilice material exclusivo"
    ],
    "correct": 0,
    "feedback": "Una sesión individual puede seguir siendo genérica. Personalizar es adaptar decisiones."
  },
  "1:10": {
    "title": "Seguridad antes de continuar",
    "assets": [],
    "steps": [
      [
        "Observación",
        "Un síntoma nuevo no debe atribuirse automáticamente a la técnica."
      ],
      [
        "Respuesta",
        "Interrumpe la tarea cuando corresponda y aplica el protocolo profesional de seguridad."
      ]
    ],
    "question": "Ante un mareo nuevo y marcado durante el esfuerzo, ¿qué priorizas?",
    "options": [
      "Cambiar de máquina y seguir",
      "Detener y valorar la necesidad de ayuda conforme al protocolo",
      "Medir la fuerza máxima"
    ],
    "correct": 1,
    "feedback": "El entrenamiento no debe continuar como si no existiera una señal nueva."
  },
  "1:11": {
    "title": "Documentar sin invadir privacidad",
    "assets": [],
    "steps": [
      [
        "Registro útil",
        "Registra las decisiones relevantes y condiciones de ejecución."
      ],
      [
        "Acceso",
        "Protege el registro y evita recoger información innecesaria."
      ]
    ],
    "question": "¿Qué registro es preferible?",
    "options": [
      "Una valoración clínica inventada",
      "Todas las conversaciones personales",
      "Información pertinente y verificable"
    ],
    "correct": 2,
    "feedback": "El registro debe ser útil, proporcionado y fiel a lo observado."
  },
  "1:13": {
    "title": "Coordina con otros profesionales",
    "assets": [],
    "steps": [
      [
        "Información",
        "Describe observaciones sin convertirlas en un diagnóstico."
      ],
      [
        "Coordinación",
        "Comparte únicamente la información necesaria por el canal adecuado y con base legítima."
      ]
    ],
    "question": "¿Qué mensaje es más útil para una derivación?",
    "options": [
      "Descripción concreta de los síntomas y la tarea",
      "Afirmar una lesión no confirmada",
      "Una explicación de la personalidad del cliente"
    ],
    "correct": 0,
    "feedback": "La comunicación factual facilita la coordinación sin invadir competencias."
  },
  "2:6": {
    "title": "Movimiento y relación entre superficies",
    "assets": [
      "joint"
    ],
    "steps": [
      [
        "Osteocinemática",
        "Describe el movimiento observable de los huesos."
      ],
      [
        "Artrocinemática",
        "Considera cómo se relacionan las superficies durante ese movimiento."
      ]
    ],
    "question": "¿Qué concepto describe un deslizamiento entre superficies articulares?",
    "options": [
      "Osteocinemática",
      "Artrocinemática",
      "Frecuencia de descarga"
    ],
    "correct": 1,
    "feedback": "Ambos niveles de descripción son complementarios."
  },
  "2:7": {
    "title": "Rango de movimiento frente a control",
    "assets": [],
    "steps": [
      [
        "Rango",
        "Compara una amplitud alcanzada con asistencia y la que se controla activamente."
      ],
      [
        "Tarea",
        "Evalúa qué amplitud es útil y tolerable para un objetivo concreto."
      ]
    ],
    "question": "¿Un rango pasivo amplio garantiza control activo?",
    "options": [
      "Sí",
      "Solo al calentar",
      "No"
    ],
    "correct": 2,
    "feedback": "La movilidad útil exige considerar capacidad, control y tolerancia."
  },
  "2:8": {
    "title": "Interpreta dolor e imagen con prudencia",
    "assets": [],
    "steps": [
      [
        "Imagen",
        "Una alteración estructural puede aparecer sin síntomas."
      ],
      [
        "Observación",
        "La respuesta a la tarea aporta información, pero no identifica por sí sola el origen clínico."
      ]
    ],
    "question": "¿Una imagen estructural aislada permite al entrenador atribuir la causa del dolor?",
    "options": [
      "No",
      "Sí si es una resonancia",
      "Sí si coincide con la edad"
    ],
    "correct": 0,
    "feedback": "La relación entre estructura y síntomas requiere valoración clínica."
  },
  "2:11.1": {
    "title": "Anatomía del codo",
    "assets": [
      "elbow"
    ],
    "steps": [
      [
        "Huesos",
        "Localiza húmero, cúbito y radio."
      ],
      [
        "Movimiento",
        "Distingue flexión-extensión y la rotación del antebrazo en el complejo articular."
      ]
    ],
    "question": "¿Qué hueso gira respecto al cúbito durante pronación y supinación?",
    "options": [
      "Húmero",
      "Radio",
      "Escápula"
    ],
    "correct": 1,
    "feedback": "La relación radiocubital permite la rotación del antebrazo."
  },
  "2:15": {
    "title": "Comparar variantes sin imponer una",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Objetivo",
        "Define qué capacidad buscas entrenar."
      ],
      [
        "Ajuste",
        "Modifica apoyo, rango, carga o implemento según tolerancia."
      ]
    ],
    "question": "¿Qué criterio decide entre dos variantes?",
    "options": [
      "La que imita mejor una fotografía",
      "La más compleja",
      "Su adecuación al objetivo y la persona"
    ],
    "correct": 2,
    "feedback": "Una variante debe responder al contexto de la tarea."
  },
  "3:2.1": {
    "title": "Tejidos que organizan el músculo",
    "assets": [
      "muscle"
    ],
    "steps": [
      [
        "Escalas",
        "Identifica el músculo completo, fascículo y fibra."
      ],
      [
        "Continuidad",
        "Los envoltorios conjuntivos participan en la organización y transmisión de fuerza."
      ]
    ],
    "question": "¿Un fascículo contiene varias fibras?",
    "options": [
      "Sí",
      "No, contiene huesos",
      "Solo si está en contracción"
    ],
    "correct": 0,
    "feedback": "Fascículo y fibra corresponden a escalas distintas."
  },
  "3:4": {
    "title": "Reclutamiento y frecuencia",
    "assets": [
      "neuron"
    ],
    "steps": [
      [
        "Unidad motora",
        "Relaciona una motoneurona con las fibras musculares que inerva."
      ],
      [
        "Control",
        "La fuerza puede modularse mediante reclutamiento y frecuencia de descarga."
      ]
    ],
    "question": "¿Qué puede aumentar la producción de fuerza neural?",
    "options": [
      "Acortar únicamente los tendones",
      "Reclutar unidades y modificar su descarga",
      "Disminuir todo reclutamiento"
    ],
    "correct": 1,
    "feedback": "El control neural regula la producción de fuerza."
  },
  "3:7.1": {
    "title": "Acciones musculares en una tarea real",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Descenso",
        "La musculatura puede producir fuerza mientras se alarga bajo carga."
      ],
      [
        "Ascenso",
        "La acción concéntrica contribuye a vencer la resistencia; también existe producción de fuerza sin cambio apreciable de longitud."
      ]
    ],
    "question": "¿Qué describe una acción excéntrica?",
    "options": [
      "Ausencia de tensión",
      "Acortamiento bajo carga",
      "Alargamiento mientras se produce fuerza"
    ],
    "correct": 2,
    "feedback": "La acción excéntrica implica producción de fuerza durante el alargamiento."
  },
  "3:10.1": {
    "title": "Recto abdominal",
    "assets": [
      "abdomen"
    ],
    "steps": [
      [
        "Localización",
        "Identifica el músculo situado en la parte anterior del tronco."
      ],
      [
        "Función",
        "Relaciona su línea de acción con flexión y control de la relación entre tórax y pelvis."
      ]
    ],
    "question": "¿El recto abdominal está en la región anterior?",
    "options": [
      "Sí",
      "No, en la región posterior de la pierna",
      "Solo en contracción"
    ],
    "correct": 0,
    "feedback": "La posición anatómica permite relacionar estructura y función."
  },
  "3:10.2": {
    "title": "Oblicuos abdominales",
    "assets": [
      "abdomen"
    ],
    "steps": [
      [
        "Capas",
        "Distingue oblicuo externo e interno por su disposición."
      ],
      [
        "Coordinación",
        "Contribuyen a rotación y flexión lateral, además de tareas de control."
      ]
    ],
    "question": "¿Qué diferencia útil observas entre las capas?",
    "options": [
      "Que se encuentran en distintos huesos de la pierna",
      "La orientación de sus fibras",
      "Que una capa carece de función"
    ],
    "correct": 1,
    "feedback": "La orientación y las conexiones ayudan a comprender sus acciones."
  },
  "3:10.3": {
    "title": "Transverso abdominal",
    "assets": [
      "abdomen"
    ],
    "steps": [
      [
        "Localización",
        "Identifica una capa profunda de la pared abdominal."
      ],
      [
        "Función",
        "Participa con otros músculos en la gestión de la presión y el control del tronco."
      ]
    ],
    "question": "¿El control del tronco depende exclusivamente del transverso?",
    "options": [
      "Sí",
      "Solo durante una plancha",
      "No"
    ],
    "correct": 2,
    "feedback": "La función se organiza mediante la coordinación de varios músculos."
  },
  "3:10.4": {
    "title": "Diafragma: respiración y tronco",
    "assets": [
      "breathing"
    ],
    "steps": [
      [
        "Inspiración",
        "Observa el desplazamiento del diafragma al aumentar el volumen torácico."
      ],
      [
        "Integración",
        "La actividad respiratoria y el control del tronco se coordinan según demanda."
      ]
    ],
    "question": "¿El diafragma interviene en la respiración tranquila?",
    "options": [
      "Sí",
      "Solo en esfuerzo máximo",
      "No"
    ],
    "correct": 0,
    "feedback": "Es el principal músculo inspiratorio en reposo."
  },
  "3:12.1": {
    "title": "Glúteo mayor",
    "assets": [
      "gluteal"
    ],
    "steps": [
      [
        "Anatomía",
        "Identifica la capa superficial de la región glútea."
      ],
      [
        "Función",
        "Contribuye a extensión de cadera y otras acciones según la posición."
      ]
    ],
    "question": "¿Qué tarea exige extensión de cadera?",
    "options": [
      "Flexionar solamente el codo",
      "Elevarse desde una posición de cadera flexionada",
      "Girar la cabeza"
    ],
    "correct": 1,
    "feedback": "La extensión de cadera forma parte de muchas tareas de ascenso."
  },
  "3:12.2": {
    "title": "Glúteos medio y menor",
    "assets": [
      "gluteal"
    ],
    "steps": [
      [
        "Capas",
        "Compara su posición respecto al glúteo mayor."
      ],
      [
        "Apoyo unilateral",
        "Relaciona su función con el control de pelvis y cadera durante tareas de apoyo."
      ]
    ],
    "question": "¿La estabilidad en apoyo unilateral depende de un solo músculo?",
    "options": [
      "Sí",
      "Solo del glúteo medio",
      "No"
    ],
    "correct": 2,
    "feedback": "Intervienen varias estructuras y la coordinación del movimiento."
  },
  "3:12.7": {
    "title": "Compartimentos musculares de la pierna",
    "assets": [
      "lowerLeg"
    ],
    "steps": [
      [
        "Anterior",
        "Relaciona el compartimento anterior con dorsiflexión."
      ],
      [
        "Posterior",
        "Identifica gastrocnemio y sóleo como contribuyentes a la flexión plantar."
      ]
    ],
    "question": "¿Qué acción realizan principalmente gastrocnemio y sóleo en el tobillo?",
    "options": [
      "Flexión plantar",
      "Dorsiflexión",
      "Extensión de codo"
    ],
    "correct": 0,
    "feedback": "Ambos forman el tríceps sural y contribuyen a la flexión plantar."
  },
  "3:13.2": {
    "title": "Bisagra: relaciona cadera y tarea",
    "assets": [
      "deadlift"
    ],
    "steps": [
      [
        "Observación",
        "La fotografía muestra un ejemplo de competición, no una pauta universal para principiantes."
      ],
      [
        "Aplicación",
        "Modifica carga, altura de partida y rango para ajustar la tarea."
      ]
    ],
    "question": "¿La fotografía determina la variante adecuada para todos?",
    "options": [
      "Sí",
      "No",
      "Solo en competición"
    ],
    "correct": 1,
    "feedback": "Las demandas de la tarea y la capacidad individual orientan la selección."
  },
  "4:2.3": {
    "title": "Conducción eléctrica cardíaca",
    "assets": [
      "conduction"
    ],
    "steps": [
      [
        "Inicio",
        "Localiza el nodo sinoauricular y la propagación por las aurículas."
      ],
      [
        "Conducción",
        "Observa nodo auriculoventricular y sistema que lleva la activación a los ventrículos."
      ]
    ],
    "question": "¿La conducción eléctrica equivale a la fuerza contráctil?",
    "options": [
      "Son idénticas",
      "Solo durante el ejercicio",
      "No: coordina la activación, pero no es la contracción"
    ],
    "correct": 2,
    "feedback": "La actividad eléctrica y mecánica se relacionan, pero son distintas."
  },
  "4:10": {
    "title": "Ventilación y demanda de ejercicio",
    "assets": [],
    "steps": [
      [
        "Esfuerzo moderado",
        "Observa la evolución de la ventilación y la capacidad de conversar."
      ],
      [
        "Esfuerzo más intenso",
        "El habla puede dificultarse y la ventilación aumentar de forma desproporcionada."
      ]
    ],
    "question": "¿Una conversación más difícil establece por sí sola un umbral medido en laboratorio?",
    "options": [
      "No",
      "Sí con cualquier persona",
      "Sí si hay sudor"
    ],
    "correct": 0,
    "feedback": "La prueba del habla es una herramienta práctica, no una medición directa de umbrales."
  },
  "4:13.4": {
    "title": "Utiliza la prueba del habla",
    "assets": [],
    "steps": [
      [
        "Conversación",
        "Una frase cómoda puede aportar una señal de intensidad tolerable."
      ],
      [
        "Limitación",
        "Contrasta con esfuerzo percibido, síntomas y carga externa."
      ]
    ],
    "question": "¿Qué uso es más defendible?",
    "options": [
      "Utilizar el habla como único diagnóstico",
      "Integrar la señal con otras medidas",
      "Ignorar los síntomas si se puede hablar"
    ],
    "correct": 1,
    "feedback": "Triangular indicadores mejora la interpretación individual."
  },
  "5:3": {
    "title": "Respuesta aguda y adaptación",
    "assets": [],
    "steps": [
      [
        "Sesión",
        "Observa una respuesta inmediata a una carga."
      ],
      [
        "Semanas",
        "Distingue una adaptación sostenida de la variación puntual."
      ]
    ],
    "question": "¿Una subida hormonal tras una sesión demuestra crecimiento muscular futuro?",
    "options": [
      "Sí",
      "Solo con intensidad alta",
      "No"
    ],
    "correct": 2,
    "feedback": "Una respuesta aguda no demuestra por sí sola una adaptación crónica."
  },
  "5:4": {
    "title": "Cortisol: interpreta el contexto",
    "assets": [
      "endocrine"
    ],
    "steps": [
      [
        "Origen",
        "Localiza las glándulas suprarrenales."
      ],
      [
        "Contexto",
        "El momento del día, el ejercicio y otras variables modifican la señal."
      ]
    ],
    "question": "¿La apariencia física permite diagnosticar exceso de cortisol?",
    "options": [
      "No",
      "Sí si existe grasa abdominal",
      "Solo en deportistas"
    ],
    "correct": 0,
    "feedback": "Los síntomas o la apariencia aislados no permiten establecer ese diagnóstico."
  },
  "5:10": {
    "title": "Sueño y capacidad del día",
    "assets": [],
    "steps": [
      [
        "Datos",
        "Contrasta duración, calidad percibida y rendimiento habitual."
      ],
      [
        "Ajuste",
        "Una decisión de entrenamiento considera la respuesta real, no una sola noche."
      ]
    ],
    "question": "Tras dormir peor, ¿cuál es el primer criterio útil?",
    "options": [
      "Eliminar automáticamente toda actividad",
      "Revisar el contexto y ajustar si procede",
      "Duplicar intensidad para compensar"
    ],
    "correct": 1,
    "feedback": "El ajuste debe responder a capacidad, síntomas y objetivo."
  },
  "5:11": {
    "title": "Localiza el metabolismo oxidativo",
    "assets": [
      "mito"
    ],
    "steps": [
      [
        "Matriz",
        "Observa la matriz mitocondrial, relacionada con rutas como el ciclo de Krebs."
      ],
      [
        "Membrana interna",
        "Localiza crestas y membrana interna, donde actúan la cadena respiratoria y ATP sintasa."
      ]
    ],
    "question": "¿Dónde se localiza la cadena respiratoria mitocondrial?",
    "options": [
      "En los meniscos",
      "En la membrana externa exclusivamente",
      "En la membrana interna"
    ],
    "correct": 2,
    "feedback": "La organización de la mitocondria permite el acoplamiento entre transporte electrónico y síntesis de ATP."
  },
  "6:4": {
    "title": "Especificidad y transferencia",
    "assets": [],
    "steps": [
      [
        "Tarea",
        "Identifica el resultado deseado: fuerza, capacidad o habilidad."
      ],
      [
        "Transferencia",
        "Elige estímulos que compartan demandas relevantes y comprueba su efecto."
      ]
    ],
    "question": "¿Qué demuestra mejor la transferencia?",
    "options": [
      "Mejora en la tarea de interés",
      "Que dos ejercicios se parezcan visualmente",
      "Que se sude más"
    ],
    "correct": 0,
    "feedback": "La transferencia se comprueba por los resultados relevantes."
  },
  "6:7": {
    "title": "Recuperación entre exposiciones",
    "assets": [],
    "steps": [
      [
        "Estímulo",
        "Compara el trabajo realizado y la demanda."
      ],
      [
        "Respuesta",
        "Revisa rendimiento, fatiga, tolerancia y posibilidad de repetir trabajo de calidad."
      ]
    ],
    "question": "¿La recuperación se decide solo por un número fijo de horas?",
    "options": [
      "Sí",
      "No",
      "Solo con entrenamiento de fuerza"
    ],
    "correct": 1,
    "feedback": "La recuperación depende de la dosis, la persona y el contexto."
  },
  "6:17": {
    "title": "Gestión de fatiga",
    "assets": [],
    "steps": [
      [
        "Señales",
        "Compara rendimiento a igual tarea en condiciones similares."
      ],
      [
        "Ajuste",
        "Si la fatiga reduce calidad repetidamente, revisa dosis, descanso y otros factores."
      ]
    ],
    "question": "¿Una mala repetición identifica por sí sola fatiga del sistema nervioso central?",
    "options": [
      "Sí",
      "Sí si es un ejercicio pesado",
      "No"
    ],
    "correct": 2,
    "feedback": "Describe primero la observación; evita atribuir mecanismos no medidos."
  },
  "6:19": {
    "title": "Progreso: compara condiciones",
    "assets": [],
    "steps": [
      [
        "Resultado",
        "Registra una capacidad o tarea relevante."
      ],
      [
        "Proceso",
        "Comprueba asistencia, trabajo y condiciones de medición."
      ]
    ],
    "question": "¿Qué comparación aporta más información?",
    "options": [
      "La misma prueba bajo condiciones comparables",
      "Dos pruebas distintas sin registro",
      "La sensación de un día aislado"
    ],
    "correct": 0,
    "feedback": "Comparabilidad y tendencias ayudan a interpretar cambios."
  },
  "7:4": {
    "title": "Interpreta una cifra nutricional",
    "assets": [],
    "steps": [
      [
        "Estudio",
        "Comprueba población, intervención, comparador y resultado."
      ],
      [
        "Aplicación",
        "Distingue un efecto medio de una respuesta individual."
      ]
    ],
    "question": "¿Una media de un estudio prescribe automáticamente la cantidad de todos?",
    "options": [
      "Sí",
      "No",
      "Solo si la muestra es grande"
    ],
    "correct": 1,
    "feedback": "La aplicabilidad depende del contexto y la pregunta."
  },
  "7:6": {
    "title": "Peso y composición corporal",
    "assets": [],
    "steps": [
      [
        "Medición",
        "El peso incluye agua, glucógeno, tejido magro y grasa."
      ],
      [
        "Tendencia",
        "Observa varias mediciones comparables y otros indicadores relevantes."
      ]
    ],
    "question": "¿Un descenso de 1 kg en un día equivale necesariamente a grasa perdida?",
    "options": [
      "Sí",
      "Solo si se hizo cardio",
      "No"
    ],
    "correct": 2,
    "feedback": "El peso puede fluctuar por diferentes componentes."
  },
  "7:18": {
    "title": "Suplementos: decisión basada en evidencia",
    "assets": [],
    "steps": [
      [
        "Necesidad",
        "Define el problema concreto y si existe una alternativa alimentaria."
      ],
      [
        "Calidad y seguridad",
        "Revisa evidencia, riesgos y posibles conflictos de interés."
      ]
    ],
    "question": "¿Qué conviene hacer antes de recomendar un suplemento?",
    "options": [
      "Valorar necesidad, evidencia y competencia",
      "Seleccionar el de mayor comisión",
      "Elegir según el anuncio"
    ],
    "correct": 0,
    "feedback": "La recomendación debe estar justificada y respetar los límites profesionales."
  },
  "8:4": {
    "title": "Anamnesis: pregunta y confirma",
    "assets": [],
    "steps": [
      [
        "Escucha",
        "Recoge objetivos, actividad, contexto y limitaciones pertinentes."
      ],
      [
        "Confirmación",
        "Resume lo comprendido y evita atribuir causas clínicas."
      ]
    ],
    "question": "¿Qué pregunta aporta información útil?",
    "options": [
      "¿Por qué no tienes disciplina?",
      "¿Qué tareas te cuestan y en qué condiciones?",
      "¿Cuál crees que es tu diagnóstico?"
    ],
    "correct": 1,
    "feedback": "Las preguntas descriptivas ayudan a identificar necesidades sin diagnosticar."
  },
  "8:9": {
    "title": "Selecciona una prueba útil",
    "assets": [],
    "steps": [
      [
        "Pregunta",
        "Define qué decisión necesitas tomar."
      ],
      [
        "Prueba",
        "Comprueba seguridad, validez, fiabilidad y viabilidad."
      ]
    ],
    "question": "¿Qué prueba debe elegirse?",
    "options": [
      "La más agotadora",
      "La que utiliza más tecnología",
      "La que aporta información útil para la decisión"
    ],
    "correct": 2,
    "feedback": "Medir más no equivale a evaluar mejor."
  },
  "8:13": {
    "title": "Observa el movimiento",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Descripción",
        "Registra rango, apoyos y ejecución en una tarea definida."
      ],
      [
        "Comparación",
        "Modifica una variable y observa si cambia la respuesta."
      ]
    ],
    "question": "¿Qué descripción es más verificable?",
    "options": [
      "El rango disminuye al aumentar la carga",
      "La persona tiene una mala anatomía",
      "Su cuerpo está desalineado para siempre"
    ],
    "correct": 0,
    "feedback": "Las observaciones deben ser específicas y comprobables."
  },
  "8:20": {
    "title": "Reevaluación con criterio",
    "assets": [],
    "steps": [
      [
        "Referencia",
        "Recupera el objetivo y la línea base."
      ],
      [
        "Comparación",
        "Repite un procedimiento útil y registra condiciones."
      ]
    ],
    "question": "¿Cuándo conviene cambiar el programa?",
    "options": [
      "Siempre que cambie una cifra",
      "Cuando la evidencia y contexto lo justifiquen",
      "Cada día para evitar adaptación"
    ],
    "correct": 1,
    "feedback": "La reevaluación debe orientar una decisión, no generar cambios por rutina."
  },
  "9:8.2": {
    "title": "Bisagra y levantamiento desde el suelo",
    "assets": [
      "deadlift"
    ],
    "steps": [
      [
        "Ejemplo",
        "Observa una tarea real de competición; no constituye una técnica obligatoria."
      ],
      [
        "Ajuste",
        "Compara altura inicial, carga y recorrido según objetivo y capacidad."
      ]
    ],
    "question": "¿Qué modificación puede facilitar una tarea inicial de levantamiento?",
    "options": [
      "Exigir siempre la misma carga de competición",
      "Aumentar carga pese a pérdida de control",
      "Elevar el punto de partida si resulta adecuado"
    ],
    "correct": 2,
    "feedback": "La altura de inicio es una variable de adaptación, no un juicio sobre la persona."
  },
  "9:8.3": {
    "title": "Zancada y apoyo unilateral",
    "assets": [
      "lunge"
    ],
    "steps": [
      [
        "Apoyos",
        "Observa posición de pies y base de soporte."
      ],
      [
        "Progresión",
        "Ajusta apoyo externo, rango o carga según capacidad."
      ]
    ],
    "question": "¿Qué variable permite adaptar una zancada sin aumentar carga?",
    "options": [
      "Apoyo y rango de movimiento",
      "Solo el peso externo",
      "Ninguna"
    ],
    "correct": 0,
    "feedback": "El apoyo y el rango modifican las demandas de la tarea."
  },
  "9:8.4": {
    "title": "Empuje horizontal",
    "assets": [
      "pushup"
    ],
    "steps": [
      [
        "Tarea",
        "Identifica el empuje del cuerpo respecto al apoyo."
      ],
      [
        "Variantes",
        "Cambiar inclinación o apoyos altera la demanda y permite graduar la dificultad."
      ]
    ],
    "question": "¿Cómo puede adaptarse una flexión a menor demanda?",
    "options": [
      "Aumentar velocidad a cualquier precio",
      "Modificar la inclinación o apoyo",
      "Eliminar el control"
    ],
    "correct": 1,
    "feedback": "La geometría de apoyo modifica las demandas mecánicas."
  },
  "9:8.5": {
    "title": "Tracción horizontal",
    "assets": [
      "row"
    ],
    "steps": [
      [
        "Observación",
        "Identifica el desplazamiento del cuerpo respecto a los agarres."
      ],
      [
        "Variación",
        "Cambiar la inclinación y la posición de apoyo puede modificar la carga relativa."
      ]
    ],
    "question": "¿La única manera de progresar es añadir peso externo?",
    "options": [
      "Sí",
      "Solo con máquinas",
      "No"
    ],
    "correct": 2,
    "feedback": "También pueden modificarse palancas, recorrido y otros parámetros de la tarea."
  },
  "9:10": {
    "title": "Rango y tolerancia",
    "assets": [],
    "steps": [
      [
        "Objetivo",
        "Define la amplitud necesaria para la tarea."
      ],
      [
        "Adaptación",
        "Valora control y respuesta a la exposición progresiva."
      ]
    ],
    "question": "¿Un mayor rango es siempre mejor?",
    "options": [
      "No; depende de la tarea",
      "Sí en cualquier ejercicio",
      "Solo si se fuerza"
    ],
    "correct": 0,
    "feedback": "El rango debe responder al objetivo y a la tolerancia."
  },
  "9:13": {
    "title": "Regresión y progresión de una tarea",
    "assets": [
      "squat"
    ],
    "steps": [
      [
        "Regresión",
        "Conserva el propósito reduciendo una demanda que impide realizar la tarea."
      ],
      [
        "Progresión",
        "Aumenta la exigencia cuando la persona puede tolerarla y controlarla."
      ]
    ],
    "question": "¿Qué significa regresar una tarea?",
    "options": [
      "Que el cliente ha fracasado",
      "Que se ajusta la demanda al objetivo y capacidad",
      "Que debe abandonarse el objetivo"
    ],
    "correct": 1,
    "feedback": "Las adaptaciones de tarea son decisiones profesionales, no juicios morales."
  },
  "10:5": {
    "title": "Inspección antes de la sesión",
    "assets": [],
    "steps": [
      [
        "Entorno",
        "Revisa estabilidad del material, accesos y condiciones."
      ],
      [
        "Persona",
        "Pregunta por cambios relevantes y confirma que la tarea es compatible."
      ]
    ],
    "question": "¿Qué debe hacerse si un soporte presenta un defecto que compromete seguridad?",
    "options": [
      "Usarlo con menos peso sin comprobar",
      "Dejarlo para después",
      "Retirarlo del uso y gestionar la incidencia"
    ],
    "correct": 2,
    "feedback": "Un control preventivo evita exponer a la persona al peligro."
  },
  "10:10": {
    "title": "Decisión ante dolor durante una tarea",
    "assets": [],
    "steps": [
      [
        "Descripción",
        "Pregunta por inicio, localización, evolución y relación con el movimiento."
      ],
      [
        "Respuesta",
        "No atribuyas un diagnóstico; modifica o detén según contexto y protocolo."
      ]
    ],
    "question": "¿Qué dato es más útil para documentar?",
    "options": [
      "Cuándo aparece y qué tarea lo desencadena",
      "La lesión que suponemos",
      "Una etiqueta genérica de debilidad"
    ],
    "correct": 0,
    "feedback": "Describir hechos ayuda a tomar decisiones y coordinar valoración."
  },
  "10:17": {
    "title": "Ética en publicidad",
    "assets": [],
    "steps": [
      [
        "Afirmación",
        "Distingue un resultado observado de una promesa universal."
      ],
      [
        "Responsabilidad",
        "Evita testimonios o cifras que induzcan a conclusiones no respaldadas."
      ]
    ],
    "question": "¿Qué mensaje resulta más defendible?",
    "options": [
      "Garantizar el mismo resultado a todos",
      "Explicar el servicio, límites y variabilidad",
      "Prometer una curación clínica"
    ],
    "correct": 1,
    "feedback": "La comunicación debe ser veraz y no atribuir resultados garantizados."
  }
})


// Spanish editorial register. Keep previous references in source history, but
// render only Spanish-labelled figures, numbered plates and unlabelled photographs.
Object.assign(scienceMedia, {
  "bones": {
    "file": "Sistema_esquelético.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/5e/Sistema_esquel%C3%A9tico.png",
    "alt": "Esqueleto humano: nombres de los huesos en español",
    "credit": "Kazukiokumura; versión AAbelardoo",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "longBone": {
    "file": "Structure_of_a_Long_Bone-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/9/97/Structure_of_a_Long_Bone-es.png",
    "alt": "Estructura de un hueso largo: epífisis, metáfisis, diáfisis, hueso compacto y esponjoso",
    "credit": "BruceBlaus / Blausen Medical; versión AAbelardoo",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/"
  },
  "joint": {
    "file": "907_Synovial_Joints_esp.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/1/18/907_Synovial_Joints_esp.jpg",
    "alt": "Corte de una articulación sinovial con sus estructuras rotuladas en español",
    "credit": "OpenStax College; versión española Posible2006 (2018)",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "spine": {
    "file": "Spinal_column_curvature_es.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/d/d6/Spinal_column_curvature_es.svg",
    "alt": "Columna vertebral humana: vista lateral y regiones",
    "credit": "Jmarchn",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "endocrine": {
    "file": "1801_The_Endocrine_System_esp.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/c/ca/1801_The_Endocrine_System_esp.jpg",
    "alt": "Principales glándulas endocrinas en español",
    "credit": "OpenStax College; versión española de 2019",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "krebs": {
    "file": "Citric_acid_cycle_with_aconitate_2-esp.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/58/Citric_acid_cycle_with_aconitate_2-esp.svg",
    "alt": "Ruta del ciclo de Krebs con metabolitos, enzimas y coenzimas",
    "credit": "Narayanese, WikiUserPedia, YassineMrabet, TotoBaggins y BQUB1819-LopezRuiz",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "myocardium": {
    "file": "Blausen_0470_HeartWall_es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/a/a0/Blausen_0470_HeartWall_es.png",
    "alt": "Pared cardíaca: endocardio, miocardio y pericardio",
    "credit": "Blausen.com staff, 2014; traducción Posible2006",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "lungs": {
    "file": "Illu_bronchi_lungs-es.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/8/8f/Illu_bronchi_lungs-es.png",
    "alt": "Pulmones, tráquea y árbol bronquial con rotulación en español",
    "credit": "Arcadian; traducción Ortisa",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "lungsFull": {
    "file": "Respiratory_system-es.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/7/7a/Respiratory_system-es.svg",
    "alt": "Aparato respiratorio humano en español",
    "credit": "Theresa Knott; versión Busca tu equilibrio / LuisCG11",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "pleura": {
    "file": "Poumons3.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/c/cb/Poumons3.jpg",
    "alt": "Lámina numerada: pulmones, pleuras, vías aéreas y alvéolos",
    "credit": "Gobierno de EE. UU.; versión numerada de 2012",
    "licence": "Dominio público en EE. UU.",
    "licenceUrl": "https://commons.wikimedia.org/wiki/File:Poumons3.jpg",
    "labels": [
      "Pleura parietal",
      "Pleura visceral",
      "Bronquio principal",
      "Bronquio secundario",
      "Bronquio terciario",
      "Bronquiolo",
      "Espacio pleural",
      "Bronquiolo terminal",
      "Vena pulmonar",
      "Saco alveolar",
      "Cavidad nasal",
      "Faringe",
      "Laringe",
      "Tráquea",
      "Hilio pulmonar",
      "Superficie mediastínica",
      "Capilar",
      "Eritrocito",
      "Arteria pulmonar",
      "Conducto alveolar",
      "Alvéolo"
    ]
  },
  "alveoli": {
    "file": "Celulasalveolo.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/3/3b/Celulasalveolo.jpg",
    "alt": "Estructura de los alvéolos y capilares con rotulación española",
    "credit": "Posible2006",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "lungsModel": {
    "file": "The_Human_Lungs.jpg",
    "src": "https://commons.wikimedia.org/wiki/Special:FilePath/The_Human_Lungs.jpg",
    "alt": "Fotografía de un modelo anatómico de pulmones humanos",
    "credit": "Edeh Sophia",
    "licence": "CC0 1.0",
    "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/"
  }
})
const spanishMedia = new Set(['heart','circulation','lungs','lungsFull','lungsModel','pleura','alveoli','bones','longBone','joint','spine','knee','planes','muscle','sarcomere','myocardium','coronaries','endocrine','krebs','mito','squat','food','lunge','row','deadlift','pushup'])
scienceLabs.airways.assets=['lungsFull','lungs','lungsModel']
scienceLabs.pleura.assets=['lungs','pleura','lungsModel']
scienceLabs.pleura.steps=[
  ['1 · Pleura parietal','En la lámina numerada, localiza el 1: reviste la pared torácica.'],
  ['2 · Pleura visceral','Localiza el 2: recubre directamente el pulmón.'],
  ['7 · Espacio pleural','Entre ambas hojas existe un espacio potencial con una fina película de líquido.'],
  ['Pulmones','Observa la posición de ambos pulmones y sus relaciones con el tórax.']
]
scienceLabs.exchange.assets=['alveoli','pleura']
scienceLabs.breathing.assets=['lungsFull']
levelOneLabs['2:3'].assets=['bones','longBone']
levelOneLabs['2:3'].steps=[['Esqueleto','Localiza cráneo, columna, costillas, pelvis y huesos de los miembros.'],['Hueso largo','Observa las epífisis, metáfisis y diáfisis, además del tejido compacto y esponjoso.'],['Función','Relaciona arquitectura, soporte y transmisión de fuerza.']]
levelOneLabs['4:2.2'].assets=['myocardium','coronaries']


scienceMedia.mechanic = {
 file:'Mecánica_respiratoria.png',src:'https://commons.wikimedia.org/wiki/Special:FilePath/Mec%C3%A1nica_respiratoria.png',
 alt:'Mecánica respiratoria: diafragma, intercostales e inspiración y espiración',
 credit:'Ivaabca (2012)',licence:'CC BY-SA 3.0',licenceUrl:'https://creativecommons.org/licenses/by-sa/3.0/'
}
spanishMedia.add('mechanic')
scienceLabs.breathing.assets=['mechanic','lungsFull']
levelOneLabs['3:10.4'].assets=['mechanic']
const chapterVisualAssets: Record<string,string[]> = {
 '2:1':['bones'],'2:2':['planes'],'2:3':['bones','longBone'],'2:4':['longBone'],'2:5':['joint'],'2:6':['joint'],'2:9':['spine'],'2:13':['knee'],
 '3:1':['muscle'],'3:2':['muscle','sarcomere'],'3:3':['muscle'],'3:7':['muscle'],'3:10':['mechanic'],
 '4:1':['circulation','lungsFull'],'4:2':['heart'],'4:3':['circulation'],'4:8':['lungs','lungsFull','lungsModel'],'4:9':['alveoli'],'4:11':['mechanic'],
 '5:2':['endocrine'],'5:4':['endocrine'],'5:5':['endocrine'],'5:6':['endocrine'],'5:7':['endocrine'],'5:8':['endocrine'],'5:8.2':['endocrine'],'5:8.3':['endocrine'],'5:11':['mito'],
 '7:1':['food'],'7:12':['food'],'9:3':['squat'],'9:5':['spine'],'9:6':['knee'],'9:8':['squat','deadlift','lunge']
}
Object.assign(scienceMedia, {
  "hip": {
    "file": "903_Multiaxial_Joint_esp.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/2/21/903_Multiaxial_Joint_esp.jpg",
    "alt": "Cadera: acetábulo, cabeza femoral y ejes de movimiento",
    "credit": "OpenStax College; versión española Posible2006",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "neuron": {
    "file": "Structure_of_Neuron_esp.jpg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/c/cb/Structure_of_Neuron_esp.jpg",
    "alt": "Neurona: dendritas, cuerpo celular, axón y mielina",
    "credit": "Sanu N; versión española Posible2006",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "upperLimb": {
    "file": "Huesos_del_miembro_superior.svg",
    "src": "https://upload.wikimedia.org/wikipedia/commons/d/d4/Huesos_del_miembro_superior.svg",
    "alt": "Huesos del miembro superior: hombro, brazo, antebrazo y mano",
    "credit": "Torax",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/"
  },
  "lowerLeg": {
    "file": "1123_Muscles_of_the_Leg_that_Move_the_Foot_and_Toes_b_esp.png",
    "src": "https://upload.wikimedia.org/wikipedia/commons/5/5c/1123_Muscles_of_the_Leg_that_Move_the_Foot_and_Toes_b_esp.png",
    "alt": "Musculatura posterior de la pierna y tendones",
    "credit": "OpenStax College; versión española Posible2006",
    "licence": "CC BY-SA 3.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  }
})
for(const id of ['hip','neuron','upperLimb','lowerLeg']) spanishMedia.add(id)
Object.assign(chapterVisualAssets, {'2:10':['upperLimb'],'2:11':['upperLimb'],'2:12':['hip'],'3:4':['neuron'],'3:11':['upperLimb'],'3:12':['hip','knee','lowerLeg']})
levelOneLabs['2:10'].assets=['upperLimb']
levelOneLabs['2:10'].steps[0]=['Hombro','Identifica húmero, clavícula y escápula.']
levelOneLabs['3:11'].assets=['upperLimb']
levelOneLabs['3:12'].assets=['hip','knee','lowerLeg']
function lessonVisualKey(module:unknown,parent:string) {
 const number=/^(\d+(?:\.\d+)?)\.\s/.exec(parent.trim())?.[1]
 return number?String(module)+':'+number:''
}
function LessonVisualMap({data,title}:{data:VisualLessonMap;title:string}) {
 const [selected,setSelected]=useState(0)
 const label=data.mode==='flow'?'PROCESO Y SECUENCIA':data.mode==='compare'?'COMPARACIÓN DE CONCEPTOS':'RELACIÓN ENTRE CONCEPTOS'
 return <section className={styles.lessonVisualMap} aria-label={'Mapa visual de '+title}>
   <div className={styles.visualMapHeader}><small>{label}</small><h3>Comprende la lección de un vistazo</h3><p>Selecciona un concepto para explorar cómo se relaciona con el tema.</p></div>
   <div className={[styles.visualMapNodes,data.mode==='flow'?styles.visualMapFlow:data.mode==='compare'?styles.visualMapCompare:styles.visualMapNetwork].join(' ')} role="group" aria-label="Conceptos de la lección">
    {data.nodes.map((node,i)=><button type="button" key={i} aria-pressed={i===selected} onClick={()=>setSelected(i)}><span className={styles.visualMapIndex}>{String(i+1).padStart(2,'0')}</span><strong>{node[0]}</strong><span className={styles.visualMapPreview}>{node[1]}</span></button>)}
   </div>
   <div className={styles.visualMapDetail} aria-live="polite"><small>CONCEPTO {selected+1} DE {data.nodes.length}</small><strong>{data.nodes[selected][0]}</strong><p>{data.nodes[selected][1]}</p></div>
 </section>
}

function Vo2Curve() {
 const [plateau,setPlateau]=useState(true)
 const [stage,setStage]=useState(4)
 const values=plateau?[1.0,1.55,2.1,2.65,3.0,3.02,3.02]:[1.0,1.45,1.9,2.35,2.75,3.1,3.35]
 const x=(i:number)=>70+i*73
 const y=(v:number)=>250-v*62
 return <section className={styles.scienceLab} aria-label="Gráfico didáctico de VO2 máximo y pico">
 <div className={styles.scienceLabHeader}><small>LABORATORIO · CURVA DE CONSUMO DE OXÍGENO</small><h3>VO₂ máximo y VO₂ pico</h3><p>Ejemplo hipotético para comparar la forma de una curva de prueba incremental. No son datos de una persona ni criterios diagnósticos.</p></div>
 <div className={styles.scienceSteps} role="group" aria-label="Tipo de curva"><button aria-pressed={plateau} onClick={()=>setPlateau(true)} type="button">Con meseta ilustrativa</button><button aria-pressed={!plateau} onClick={()=>setPlateau(false)} type="button">Sin meseta evidente</button></div>
 <div className={styles.vo2Chart}><svg viewBox="0 0 560 300" role="img" aria-label="Curva hipotética de consumo de oxígeno durante una prueba incremental">
 {Array.from({length:5},(_,i)=><g key={i}><line x1="70" x2="510" y1={y(i)} y2={y(i)} stroke="#dbe4f0"/><text x="54" y={y(i)+4} fontSize="12" textAnchor="end" fill="#334155">{i}</text></g>)}
 <line x1="70" x2="70" y1="2" y2="250" stroke="#334155" strokeWidth="2"/><line x1="70" x2="510" y1="250" y2="250" stroke="#334155" strokeWidth="2"/>
 <text x="12" y="12" fontSize="12" fill="#334155">L/min</text><text x="290" y="292" textAnchor="middle" fontSize="13" fill="#334155">Etapas de carga creciente (ejemplo)</text>
 <polyline points={values.map((v,i)=>x(i)+','+y(v)).join(' ')} fill="none" stroke="#2563eb" strokeWidth="4" strokeLinejoin="round"/>
 {values.map((v,i)=><g key={i}><circle cx={x(i)} cy={y(v)} r={i===stage?7:4} fill={i===stage?'#0891b2':'#2563eb'}/><text x={x(i)} y="269" fontSize="12" textAnchor="middle" fill="#334155">{i+1}</text></g>)}
 <line x1={x(stage)} x2={x(stage)} y1={y(values[stage])} y2="250" stroke="#0891b2" strokeDasharray="5 4"/>
 </svg></div>
 <div className={styles.scienceDetail}><label>Etapa seleccionada: <strong>{stage+1} de 7</strong><input type="range" min="0" max="6" step="1" value={stage} onChange={e=>setStage(Number(e.target.value))}/></label>
 <div className={styles.scienceMetrics}><div>VO₂ de la etapa<strong>{values[stage].toFixed(2)} L/min</strong></div><div>Mayor valor del ejemplo<strong>{Math.max(...values).toFixed(2)} L/min</strong></div></div>
 <p>{plateau?'El ejemplo muestra una estabilización del consumo pese a aumentar la carga. Una prueba real requiere análisis de gases y criterios de validez.':'Sin una meseta evidente puede informarse el mayor consumo medido, VO₂ pico, según protocolo y contexto.'}</p></div>
 </section>
}

function resolveLevelOneExploration(module: unknown, title:string, parent:string, first:boolean) {
  const sub = /^(\d+\.\d+)\./.exec(title)?.[1]
  const chapter = /^(\d+)\.\s/.exec(parent)?.[1]
  const exact = sub ? levelOneLabs[String(module)+':'+sub] : undefined
  return exact ?? (first && chapter ? levelOneLabs[String(module)+':'+chapter] : undefined)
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
  const [alternate,setAlternate]=useState(false)
  const [selectedLabel,setSelectedLabel]=useState<number|null>(null)
  const source='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(asset.file)
  const fallback='https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(asset.file)
  const imageSource=alternate?fallback:asset.src
  return <figure className={styles.scientificFigure}>
    {failed ? <p role="status">No se pudo cargar el recurso externo. <a href={source} target="_blank" rel="noreferrer">Consultar figura original</a>.</p> :
      <a href={asset.src} target="_blank" rel="noreferrer" aria-label="Ampliar ilustración"><img src={imageSource} alt={asset.alt} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={()=>{if(!alternate&&asset.src!==fallback)setAlternate(true);else setFailed(true)}}/></a>}
    {asset.labels && <div className={styles.numberedLegend} aria-label="Leyenda anatómica en español">
      <strong>Localiza los números en la lámina</strong>
      <div>{asset.labels.map((label,i)=><button key={i} type="button" aria-pressed={selectedLabel===i} onClick={()=>setSelectedLabel(i)}><b>{i+1}</b>{label}</button>)}</div>
      {selectedLabel!==null&&<p role="status">Identifica el número {selectedLabel+1} en la imagen: {asset.labels[selectedLabel]}.</p>}
    </div>}
    <figcaption>{asset.alt}. <a href={source} target="_blank" rel="noreferrer">{asset.credit}</a> · <a href={asset.licenceUrl} target="_blank" rel="noreferrer">{asset.licence}</a> · Sin modificaciones. <a href={asset.src} target="_blank" rel="noreferrer">Ampliar</a>.</figcaption>
  </figure>
}

function ScientificExploration({data}:{data:Exploration}) {
  const [step,setStep]=useState(0)
  const [answer,setAnswer]=useState<number|null>(null)
  const [checked,setChecked]=useState(false)
  return <section className={styles.scienceLab} aria-label={data.title}>
    <div className={styles.scienceLabHeader}><small>{data.assets.some(id=>spanishMedia.has(id)) ? "LABORATORIO VISUAL · EXPLORACIÓN GUIADA" : "LABORATORIO PRÁCTICO · DECISIÓN GUIADA"}</small><h3>{data.title}</h3><p>{data.assets.some(id=>spanishMedia.has(id)) ? 'Examina la ilustración o fotografía, explora los conceptos y comprueba tu comprensión.' : 'Explora el caso, compara las decisiones y comprueba tu comprensión.'}</p></div>
    {data.assets.filter(id=>spanishMedia.has(id)).map(id=><ScientificFigure key={id} asset={scienceMedia[id]}/>)}
    <div className={styles.scienceSteps} role="group" aria-label="Explorar estructuras y fases">{data.steps.map((item,i)=><button type="button" key={item[0]} aria-pressed={i===step} onClick={()=>setStep(i)}>{item[0]}</button>)}</div>
    <div className={styles.scienceDetail} aria-live="polite"><strong>{data.steps[step][0]}</strong><p>{data.steps[step][1]}</p></div>
    <div className={styles.scienceQuiz}><small>COMPROBACIÓN FORMATIVA · SIN NOTA OFICIAL</small><h4>{data.question}</h4>
      <div role="group" aria-label="Elige una respuesta">{data.options.map((option,i)=><button type="button" key={option} aria-pressed={answer===i} onClick={()=>{setAnswer(i);setChecked(false)}}>{option}</button>)}</div>
      <button type="button" className={styles.primaryButton} disabled={answer===null} onClick={()=>setChecked(true)}>Comprobar respuesta</button>
      {checked&&<p role="status"><strong>{answer===data.correct?'Correcto.':'Revisa el concepto.'}</strong> {data.feedback}</p>}
    </div>
  </section>
}


type LabInput = {label:string;unit:string;min:number;max:number;step:number;initial:number}
type NumericSpec = {title:string;description:string;inputs:LabInput[];kind:string;insight:string}
const numericLabs: Record<string,NumericSpec> = {
  "3:7.4": {
    "title": "Torque: misma fuerza, distinto brazo de momento",
    "description": "Modelo de una fuerza perpendicular al brazo de momento. No calcula la carga interna real de una articulación.",
    "inputs": [
      {
        "label": "Fuerza",
        "unit": "N",
        "min": 0,
        "max": 500,
        "step": 10,
        "initial": 200
      },
      {
        "label": "Brazo perpendicular",
        "unit": "cm",
        "min": 5,
        "max": 60,
        "step": 1,
        "initial": 25
      }
    ],
    "kind": "torque",
    "insight": "Cambia solo el brazo de momento: observa por qué la misma fuerza no implica el mismo momento externo."
  },
  "4:4.3": {
    "title": "Gasto cardíaco: dos variables, un resultado",
    "description": "Modelo aritmético simplificado; los valores no son una predicción individual.",
    "inputs": [
      {
        "label": "Frecuencia cardíaca",
        "unit": "lat/min",
        "min": 40,
        "max": 200,
        "step": 5,
        "initial": 75
      },
      {
        "label": "Volumen sistólico",
        "unit": "ml/lat",
        "min": 40,
        "max": 160,
        "step": 5,
        "initial": 80
      }
    ],
    "kind": "cardiac",
    "insight": "Compara una frecuencia más alta y un volumen sistólico menor. Ambos pueden producir un gasto similar."
  },
  "4:12.3": {
    "title": "Principio de Fick: transporte y extracción de oxígeno",
    "description": "Datos hipotéticos. Calcula VO₂ con gasto cardíaco y diferencia arteriovenosa; no estima ni mide el VO₂ máximo.",
    "inputs": [
      {
        "label": "Gasto cardíaco",
        "unit": "L/min",
        "min": 3,
        "max": 30,
        "step": 1,
        "initial": 5
      },
      {
        "label": "Diferencia arteriovenosa",
        "unit": "ml O₂/L sangre",
        "min": 30,
        "max": 180,
        "step": 5,
        "initial": 50
      }
    ],
    "kind": "fick",
    "insight": "Aumenta la diferencia arteriovenosa manteniendo el gasto. El consumo de O₂ cambia aunque el flujo sea el mismo."
  },
  "4:12.1": {
    "title": "VO₂ absoluto y relativo",
    "description": "Ejercicio de conversión de unidades, no prueba de aptitud clínica.",
    "inputs": [
      {
        "label": "Consumo absoluto",
        "unit": "ml O₂/min",
        "min": 500,
        "max": 6000,
        "step": 100,
        "initial": 3000
      },
      {
        "label": "Masa corporal",
        "unit": "kg",
        "min": 40,
        "max": 140,
        "step": 1,
        "initial": 75
      }
    ],
    "kind": "relative",
    "insight": "Mantén el consumo absoluto y cambia la masa. El valor relativo cambia sin que cambie el consumo absoluto."
  },
  "6:9.3": {
    "title": "Volumen externo: compara dos sesiones",
    "description": "Para un mismo ejercicio, usa repeticiones totales y carga externa. El tonelaje no mide por sí solo el estímulo ni la fatiga.",
    "inputs": [
      {
        "label": "Repeticiones totales",
        "unit": "rep",
        "min": 5,
        "max": 100,
        "step": 1,
        "initial": 30
      },
      {
        "label": "Carga externa",
        "unit": "kg",
        "min": 0,
        "max": 150,
        "step": 2.5,
        "initial": 50
      }
    ],
    "kind": "volume",
    "insight": "Una carga menor con más repeticiones puede dar el mismo tonelaje. Compara además esfuerzo y ejecución."
  },
  "7:5": {
    "title": "Balance energético: un modelo de un día",
    "description": "Ejemplo teórico. No es una prescripción de dieta ni predice pérdida de peso a largo plazo.",
    "inputs": [
      {
        "label": "Ingesta",
        "unit": "kcal/día",
        "min": 1200,
        "max": 4000,
        "step": 100,
        "initial": 2400
      },
      {
        "label": "Gasto",
        "unit": "kcal/día",
        "min": 1200,
        "max": 4000,
        "step": 100,
        "initial": 2500
      }
    ],
    "kind": "balance",
    "insight": "Los componentes del gasto y la ingesta varían. No extrapoles un balance de un día a una pérdida fija de grasa."
  },
  "7:7.1": {
    "title": "Proteína: convierte una referencia relativa",
    "description": "Ejercicio de cálculo con masa corporal y una cifra hipotética, no recomendación personalizada.",
    "inputs": [
      {
        "label": "Masa corporal",
        "unit": "kg",
        "min": 40,
        "max": 130,
        "step": 1,
        "initial": 75
      },
      {
        "label": "Referencia elegida",
        "unit": "g/kg/día",
        "min": 0.5,
        "max": 2.5,
        "step": 0.1,
        "initial": 1.6
      }
    ],
    "kind": "protein",
    "insight": "La cifra en gramos cambia con la masa. Su pertinencia depende del contexto y la competencia profesional."
  },
  "8:10.3": {
    "title": "Cambio observado frente al error",
    "description": "Ejemplo de una variable medida en kg, con un cambio mínimo detectable supuesto de 3 kg. No es un valor universal.",
    "inputs": [
      {
        "label": "Medición inicial",
        "unit": "kg",
        "min": 10,
        "max": 70,
        "step": 0.5,
        "initial": 40
      },
      {
        "label": "Medición posterior",
        "unit": "kg",
        "min": 10,
        "max": 70,
        "step": 0.5,
        "initial": 42
      }
    ],
    "kind": "measurement",
    "insight": "Un cambio menor que el umbral supuesto no demuestra por sí solo un cambio real; un cambio detectable no equivale automáticamente a relevancia."
  },
  "8:14.3": {
    "title": "Repeticiones submáximas: compara dos pruebas",
    "description": "Ejemplo de una prueba de repeticiones con carga fija y el mismo procedimiento.",
    "inputs": [
      {
        "label": "Primera prueba",
        "unit": "rep",
        "min": 1,
        "max": 30,
        "step": 1,
        "initial": 10
      },
      {
        "label": "Segunda prueba",
        "unit": "rep",
        "min": 1,
        "max": 30,
        "step": 1,
        "initial": 13
      }
    ],
    "kind": "reps",
    "insight": "Compara con la misma carga y el mismo criterio técnico. La familiarización y el contexto también influyen."
  }
}
function resolveNumericLab(module:unknown,title:string,parent:string,first:boolean) {
  const sub = /^(\d+\.\d+)\./.exec(title)?.[1]
  const chapter = /^(\d+)\.\s/.exec(parent)?.[1]
  return (sub ? numericLabs[String(module)+':'+sub] : undefined)
    ?? (first && chapter ? numericLabs[String(module)+':'+chapter] : undefined)
}
function NumericLab({data}:{data:NumericSpec}) {
  const [values,setValues]=useState(data.inputs.map(i=>i.initial))
  const [a,b]=values
  let label='Resultado', unit='', result=0
  switch(data.kind) {
    case 'torque':label='Momento externo';unit='N·m';result=a*b/100;break
    case 'cardiac':label='Gasto cardíaco';unit='L/min';result=a*b/1000;break
    case 'fick':label='Consumo de oxígeno';unit='ml O₂/min';result=a*b;break
    case 'relative':label='VO₂ relativo';unit='ml O₂/kg/min';result=a/b;break
    case 'volume':label='Tonelaje externo';unit='kg·rep';result=a*b;break
    case 'balance':label='Balance teórico';unit='kcal/día';result=a-b;break
    case 'protein':label='Cantidad calculada';unit='g/día';result=a*b;break
    case 'measurement':label='Cambio observado';unit='kg';result=b-a;break
    case 'reps':label='Diferencia';unit='rep';result=b-a;break
  }
  const format=(n:number)=>new Intl.NumberFormat('es-ES',{maximumFractionDigits:2}).format(n)
  return <section className={styles.scienceLab} aria-label={data.title}>
    <div className={styles.scienceLabHeader}><small>LABORATORIO CUANTITATIVO · EXPERIMENTA</small><h3>{data.title}</h3><p>{data.description}</p></div>
    <div className={styles.scienceDetail}>
      {data.inputs.map((input,i)=><label key={input.label}>{input.label}: <strong>{format(values[i])} {input.unit}</strong><input type="range" min={input.min} max={input.max} step={input.step} value={values[i]} onChange={e=>setValues(prev=>prev.map((value,j)=>j===i?Number(e.target.value):value))}/></label>)}
      <div className={styles.scienceMetrics} aria-live="polite"><div>{label}<strong>{format(result)} {unit}</strong></div><div>Variables<strong>{format(a)} · {format(b)}</strong></div></div>
      {(data.kind==='measurement')&&<p><strong>{Math.abs(result)>=3?'Alcanza el umbral hipotético.':'No alcanza el umbral hipotético.'}</strong> Compara la magnitud absoluta con 3 kg.</p>}
      <p>{data.insight}</p>
      <button type="button" className={styles.secondaryButton} onClick={()=>setValues(data.inputs.map(i=>i.initial))}>Restablecer ejemplo</button>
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
  const [navFilter,setNavFilter]=useState("")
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
  const firstChapterUnit = activeChapter?.units[0]?.index === selected
  const supplementaryLab = model && section && levelOneBatches.has(model.id) && Number(model.level)===1
    ? resolveExploration(model.module,section.title,section.parentTitle,section.unitIndex)
      ?? resolveLevelOneExploration(model.module,section.title,section.parentTitle,firstChapterUnit)
    : null
  const numericLab = model && section && levelOneBatches.has(model.id) && Number(model.level)===1
    ? resolveNumericLab(model.module,section.title,section.parentTitle,firstChapterUnit) : undefined
  const levelOneVisualKey = model && section && levelOneBatches.has(model.id) && Number(model.level)===1 ? lessonVisualKey(model.module,section.parentTitle) : ''
  const chapterMap = levelOneVisualMaps[levelOneVisualKey]
  const hasSpecificFigure = supplementaryLab?.assets.some(id=>spanishMedia.has(id)) ?? false
  const fallbackFigures = hasSpecificFigure || numericLab ? [] : (chapterVisualAssets[levelOneVisualKey] ?? []).filter(id=>spanishMedia.has(id))
  const vo2Curve = levelOneVisualKey==='4:12' && !!section?.title.startsWith('12.2.')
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
            {Number(model.level)===1 && levelOneBatches.has(model.id) && <label className={styles.moduleSelector}>CAMBIAR DE MÓDULO<select value={model.id} onChange={event=>{const url=new URL(window.location.href);url.searchParams.set('id',event.target.value);window.location.assign(url.toString())}}>{Array.from(levelOneBatches).map((id,i)=><option key={id} value={id}>Módulo {i+1} · {['Profesión','Anatomía','Sistema muscular','Fisiología I','Fisiología II','Entrenamiento','Nutrición','Evaluación','Movimiento','Seguridad'][i]}</option>)}</select></label>}
            <strong>Nivel {model.level ?? '—'} · Módulo {model.module ?? '—'}</strong>
            <small>{totalLessons} lecciones del Word · {sections.length} apartados de lectura</small>
            <small>{completedCount} apartados marcados como leídos</small>
          </div>
          <label className={styles.navSearch}>Buscar lección o apartado<input type="search" value={navFilter} onChange={e=>setNavFilter(e.target.value)} placeholder="Buscar: rodilla, 8.1…" /></label>
          <nav ref={navigationRef} className={styles.navigation} aria-label="Capítulos y apartados">
            {chapters.map((chapter, chapterIndex) => {
              const query = navFilter.trim().toLocaleLowerCase("es")
              const matches = !query || (chapter.displayTitle+" "+chapterNavigationLabel(chapter)).toLocaleLowerCase("es").includes(query) || chapter.units.some(({unit})=>unit.title.toLocaleLowerCase("es").includes(query))
              if(!matches) return null
              const expanded = !!query || expandedChapters.includes(chapter.id)
              const previousType = chapters[chapterIndex - 1]?.type
              const categoryLabel = chapter.type === 'introduction' ? 'Antes de comenzar'
                : chapter.type === 'lesson' ? 'Lecciones'
                : chapter.type === 'resources' ? 'Material complementario'
                : 'Otros apartados'
              const chapterCompleted = chapter.units.filter(item => completed.includes(item.unit.id)).length
              return (
                <div className={[styles.chapterGroup,expanded?styles.expandedGroup:"",activeChapter?.id===chapter.id?styles.currentGroup:""].filter(Boolean).join(" ")} key={chapter.id}>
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
                        <span className={styles.navNumber}>{completed.includes(unit.id) ? '✓' : unit.unitIndex===0?'I':String(unit.unitIndex).padStart(2,'0')}</span>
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
                {fallbackFigures.length>0 && <section className={styles.scienceLab} aria-label="Referencia visual de la lección"><div className={styles.scienceLabHeader}><small>REFERENCIA ANATÓMICA O APLICADA</small><h3>Visualiza las estructuras y la tarea</h3></div>{fallbackFigures.map(id=><ScientificFigure key={id} asset={scienceMedia[id]}/>)}</section>}
                {supplementaryLab && <ScientificExploration key={section.id} data={supplementaryLab}/>}
                {vo2Curve && <Vo2Curve key={section.id+':curve'}/>}
                {chapterMap && <LessonVisualMap key={section.id+':map'} data={chapterMap} title={section.parentTitle}/>}
                {numericLab && <NumericLab key={section.id+':numeric'} data={numericLab}/>}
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
