import { useState, useEffect, useRef } from 'react';
import { parseReceipt, parseVoice } from '../../utils/capture';

export default function InputHelp({ apply }) {
  const [busy, setBusy] = useState(''),
    [suggestion, set] = useState(null),
    [error, fail] = useState('');
  const ref = useRef(null);
  useEffect(
    () => () => {
      ref.current?.abort?.();
      ref.current?.terminate?.();
    },
    [],
  );
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  function listen() {
    if (
      !Speech ||
      !confirm('El navegador puede enviar el audio a su servicio de reconocimiento. ¿Continuar?')
    )
      return;
    fail('');
    set(null);
    const speech = (ref.current = new Speech());
    speech.lang = 'es-AR';
    speech.onresult = (e) => set(parseVoice(e.results[0][0].transcript));
    speech.onerror = () => fail('No se pudo interpretar la voz. Revisá el permiso del micrófono.');
    speech.onend = () => setBusy('');
    try {
      speech.start();
      setBusy('Escuchando…');
    } catch {
      fail('Micrófono no disponible.');
    }
  }
  async function scan(file) {
    if (!file) return;
    fail('');
    set(null);
    if (!file.type.startsWith('image/') || file.size > 12000000)
      return fail('Elegí una imagen de hasta 12 MB.');
    setBusy('Leyendo el ticket en este dispositivo…');
    let worker;
    try {
      const { createWorker } = await import('tesseract.js');
      worker = ref.current = await createWorker('spa', 1, {
        workerPath: '/lector/worker.min.js',
        corePath: '/lector',
        langPath: '/lector',
        workerBlobURL: false,
        cacheMethod: 'none',
        errorHandler: () => fail('No se pudo cargar el lector.'),
      });
      const { data } = await worker.recognize(file);
      const values = parseReceipt(data.text);
      if (!values.amount) fail('No reconocimos el total. Revisá la imagen o ingresalo a mano.');
      else set(values);
    } catch {
      fail('No pudimos leer el ticket. Probá otra imagen.');
    } finally {
      await worker?.terminate();
      setBusy('');
    }
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="flex gap-2 flex-wrap">
        {Speech && (
          <button className="btn-secondary" type="button" disabled={!!busy} onClick={listen}>
            Dictar
          </button>
        )}
        <label className="btn-secondary cursor-pointer">
          Leer ticket
          <input
            className="sr-only"
            type="file"
            accept="image/*"
            disabled={!!busy}
            onChange={(e) => {
              scan(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      {suggestion && (
        <div className="p-3 bg-surface3">
          <p>
            Revisá los datos · {suggestion.comment} · {suggestion.amount || 'Sin monto'} {suggestion.currency}{' '}
            {suggestion.date}
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              apply(suggestion);
              set(null);
            }}
          >
            Usar datos
          </button>{' '}
          <button type="button" onClick={() => set(null)}>
            Descartar
          </button>
        </div>
      )}
    </div>
  );
}
