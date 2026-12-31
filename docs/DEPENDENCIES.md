# Dependencias de FinTrack

En la última verificación, `npm audit` informó cero vulnerabilidades conocidas en los árboles completos de backend y frontend, incluidas las herramientas de compilación. El resultado depende de los avisos disponibles en el momento de la consulta.

Para repetir el control desde la raíz, ejecutá lo siguiente en un entorno aislado.

```sh
(cd backend && npm ci && npm audit --audit-level=high)
(cd frontend && npm ci && npm audit --audit-level=high)
```

La [validación continua](../.github/workflows/ci.yml) revisa ambos árboles y falla ante avisos altos o críticos. Revisá también los avisos de severidad menor. Si el registro de npm no responde, el control queda pendiente.

Conservá los archivos de bloqueo y verificá los cambios con la suite HTTP, la compilación y la demo. Evitá aplicar `npm audit fix --force` automáticamente. Compilá solo fuentes y configuraciones de confianza. Publicá los archivos estáticos generados y mantené el servidor de desarrollo fuera de la red pública.
