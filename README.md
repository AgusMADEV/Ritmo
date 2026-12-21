# Ritmo

Cronómetro de entrenamiento por intervalos, configurable. Defines tus ejercicios, cuánto dura cada uno (o cuántas repeticiones), los descansos y las rondas, y Ritmo te guía con una cuenta atrás grande, pitidos y voz.

Es una **app web instalable (PWA)**: se abre en el navegador, se puede añadir a la pantalla de inicio del móvil y funciona sin conexión. No necesita compilación ni dependencias.

## Funciones

- **Ejercicios por tiempo o por repeticiones.** En los de repeticiones el reloj espera a que pulses «Hecho».
- **Descansos** después de cada ejercicio y entre rondas, preparación inicial y número de rondas.
- **Rutinas de ejemplo:** Circuito HIIT, Tabata, EMOM 10, Fuerza 5×5 y Mixto.
- **Mis rutinas:** guarda y carga tus sesiones.
- **Durante el entreno:** color según la fase, pitidos en los últimos 3 segundos, aviso por voz del siguiente ejercicio, pantalla siempre encendida y atajos de teclado (espacio y flechas).
- **Historial:** cada sesión, completa o no, con detalle por ejercicio, resumen semanal, racha de días y gráfica de los últimos 14 días.

## Probarla en local

El service worker necesita servirse por `http://`, no abriendo el archivo directamente:

```bash
python3 -m http.server 8000
```

Después abre http://localhost:8000.

## Publicarla con GitHub Pages

1. En el repositorio: **Settings → Pages**.
2. En *Source* elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
3. En un minuto estará en `https://<usuario>.github.io/ritmo/`.

Para instalarla en el móvil, abre esa dirección y usa **Añadir a pantalla de inicio** (Safari en iPhone) o **Instalar app** (Chrome en Android).

Cuando publiques cambios, sube el número de `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.

## Dónde se guardan los datos

Las rutinas y el historial se guardan en el navegador del dispositivo (`localStorage`). Si borras los datos del navegador o cambias de móvil, no se conservan.

El código también sabe sincronizarlos con la cuenta del usuario cuando la página corre como artifact en claude.ai (`window.claude`). Fuera de ahí ese código no se usa. Para sincronizar entre dispositivos en la app habrá que añadir un backend propio (por ejemplo Supabase o Firebase).

## Estructura

```
index.html             Página y estructura
css/styles.css         Estilos (tema claro y oscuro)
js/app.js              Lógica: secuencia, motor del cronómetro, editor, historial
sw.js                  Service worker (modo sin conexión)
manifest.webmanifest   Datos para instalarla como app
icons/                 Iconos de la app
```

## Próximos pasos

- [ ] Publicar en GitHub Pages y probarla instalada en el móvil.
- [ ] Sincronizar rutinas e historial entre dispositivos con un backend.
- [ ] Empaquetarla con [Capacitor](https://capacitorjs.com/) para Google Play y App Store, con notificaciones y sonido con la pantalla bloqueada.
