# Instrucciones para el agente de IA

IronLog es una app web de gimnasio y nutrición con cuentas de usuario, que va a usar gente real. HTML, CSS y JavaScript sin frameworks; cuentas y datos en Supabase. La versión que se entregó en clase es otro repositorio: aquí no hay json-server.

## Antes de tocar nada

1. Lee `doc/arquitectura.md` y el documento que toque (`doc/README.md` tiene la lista).
2. Mira el código que ya resuelve algo parecido y sigue su estilo (`doc/convenciones.md`).
3. Si código y documentación no coinciden, manda el código: dilo y corrige el documento.

## Lo que no se puede hacer

- Escribir claves secretas, contraseñas o datos personales en el código, la documentación, los commits o el chat. En `js/environment.js` solo va la clave publicable.
- Quitar o relajar las reglas de `supabase/esquema.sql`. Una tabla nueva lleva las suyas y su prueba.
- Meter texto variable en el HTML sin `ui.esc()`, usar `eval()` o abrir la política de seguridad de `index.html` más de lo necesario.
- Añadir dependencias, servicios externos o analítica sin que lo pida el dueño y sin registrarlo en `doc/decisiones-tecnicas.md`.
- Decir que algo está probado sin haberlo ejecutado.

## Al terminar

1. `npm test` y `npm run revisar`.
2. Prueba a mano lo que hayas cambiado con `npm start` (los correos de prueba están en `/_correo`).
3. Actualiza `doc/` si cambian la estructura, los datos o una decisión. Si se guarda un dato nuevo de la persona, actualiza también el aviso de privacidad y `env.PRIVACY_VERSION`.
4. Resume qué has cambiado, cómo comprobarlo y qué queda pendiente.
