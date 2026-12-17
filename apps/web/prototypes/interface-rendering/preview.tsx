import { createRoot } from 'react-dom/client'

const copy = {
  en: {
    title: 'Station survey',
    coverage: 'Survey progress',
    readings: 'Field readings',
    location: 'Location',
    reading: 'Observation',
    notes: 'Operator note',
  },
  'pt-BR': {
    title: 'Levantamento da estação',
    coverage: 'Progresso do levantamento',
    readings: 'Registros de campo',
    location: 'Local',
    reading: 'Observação',
    notes: 'Nota da operação',
  },
}

type Survey = Readonly<{
  progress: { completed: number; total: number }
  readings: readonly { location: string; observation: string }[]
  note: string
}>

const survey: Survey = {
  progress: { completed: 3, total: 4 },
  readings: [
    { location: 'N-02', observation: '18.4 °C' },
    { location: 'N-03', observation: '21.1 °C' },
  ],
  note: '<status>sensor offline</status>',
}

function SurveyPreview({ labels, data }: { labels: typeof copy.en; data: Survey }) {
  const { completed, total } = data.progress
  return (
    <main>
      <h1>{labels.title}</h1>
      <div className="survey-panels">
        <section>
          <h2>{labels.coverage}</h2>
          <p className="survey-count">{completed} / {total}</p>
          <progress aria-label={labels.coverage} value={completed} max={total} />
        </section>
        <table>
          <caption>{labels.readings}</caption>
          <thead>
            <tr><th scope="col">{labels.location}</th><th scope="col">{labels.reading}</th></tr>
          </thead>
          <tbody>
            {data.readings.map(row => (
              <tr key={row.location}><th scope="row">{row.location}</th><td>{row.observation}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>{labels.notes}</summary>
        <p><code>{data.note}</code></p>
      </details>
    </main>
  )
}

const locale = document.documentElement.lang === 'pt-BR' ? 'pt-BR' : 'en'
const mount = document.createElement('div')
document.body.append(mount)
createRoot(mount).render(<SurveyPreview labels={copy[locale]} data={survey} />)
