# Next Milestone

Next Milestone es una plataforma de crowdfunding por hitos en Solana. Cualquier equipo puede publicar su propio video y speech, definir dos entregables y compartir una ficha para reunir aportes de varias personas.

La recaudación completa activa el primer hito. Los tokens permanecen en una bóveda controlada por el programa. El revisor designado valida la evidencia y libera el importe de cada entrega. Si la campaña termina con saldo pendiente, cada aportante puede reclamar la parte que le corresponde.

## Crear y compartir una campaña

1. Abre [Next Milestone](https://next-milestone-chi.vercel.app/) y elige **Crear campaña**.
2. Escribe el speech y el nombre del equipo. Elige tu archivo MP4 de hasta 100 MB. Define el entregable, el criterio de aprobación y el importe de cada hito. Designa una wallet revisora distinta de la del creador.
3. Revisa la ficha y conecta tu wallet de Devnet. La publicación incluye la carga de la propuesta y una transacción que crea la campaña y registra el SHA-256 de su ficha.
4. Comparte `/campanas/<dirección>`. Los visitantes pueden leer el speech y reproducir el video sin wallet. Los aportes, pagos y reclamos confirmados enlazan a Solana Explorer.

El creador adjunta la evidencia desde la ficha. El revisor aprueba y libera en una firma, o solicita la subsanación prevista. Las cantidades se muestran en tokens de prueba y se registran en unidades atómicas. El mint común es un SPL de Devnet de cero decimales.

## Compilar y probar

Usa Linux o WSL con Anchor **1.2.2**, Agave **4.1.2**, Rust **1.96.0** y Node **24**. En Ubuntu x86-64, `bash ci/install-solana.sh` instala los binarios. Agrega los directorios `bin` y `solana-release/bin` del instalador a tu `PATH`.

```bash
anchor build
cargo test --workspace --locked
npm ci --ignore-scripts --prefix scripts
npm run test:local --prefix scripts
npm ci --prefix web
npm test --prefix web
npm run build --prefix web
npm run dev --prefix web
```

Para comprobar las Functions con configuración de proyecto, usa `vercel dev` desde `web/`. `npm run dev` sirve la interfaz y permite revisar el formulario y su vista previa.

En Windows con Docker Desktop en modo Linux, usa PowerShell. El perfil de prueba habilita las llamadas `io_uring` que necesita Agave y ejecuta el validador con red aislada.

```powershell
docker build -f ci/Dockerfile -t next-milestone/solana-toolchain:1.2.2 .
docker run --rm --mount "type=bind,source=$($PWD.Path),target=/workspace" `
  --mount 'type=volume,source=next-milestone-scripts-deps,target=/workspace/scripts/node_modules' `
  next-milestone/solana-toolchain:1.2.2 bash -c 'set -e; anchor build; npm ci --ignore-scripts --prefix scripts'
$validatorProfilePath = & ./ci/docker-validator-profile.ps1
docker run --rm --network none --cap-drop ALL --security-opt "seccomp=$validatorProfilePath" `
  --mount "type=bind,source=$($PWD.Path),target=/workspace,readonly" `
  --mount 'type=volume,source=next-milestone-scripts-deps,target=/workspace/scripts/node_modules,readonly' `
  next-milestone/solana-toolchain:1.2.2 npm run test:local --prefix scripts
```

La aceptación comprueba que la creación y el registro de la propuesta se procesen juntos. El escenario de fondos concilia **600 + 400** aportados, **300** pagados y **420 + 280** devueltos, en ambos órdenes de reclamo. También cubre dos pagos consecutivos, meta fallida, plazos y cobros duplicados. Las pruebas de la API comprueban los permisos de carga y el hash de los documentos.

## Guía de validación por actor

El [piloto con participantes en Devnet](docs/piloto-devnet.md) describe la prueba de pagos, devoluciones y comprobación pública, con un acta para registrar firmas y saldos.

Desde **Tu participación** en la ficha, conecta la wallet correspondiente a cada paso. El recorrido completo se puede observar desde la [campaña de demostración de Ruta Clara](https://next-milestone-chi.vercel.app/campanas/F1j88UmgtVTxpHLt3SoaKZoag8X2kAPgm6FiUgNtToKw).

| Actor | Acción | Resultado esperado |
|---|---|---|
| Creador | **Publicar en Devnet** en el editor | La propuesta se registra y la campaña entra en recaudación. |
| Aportantes A y B | **Aportar al proyecto** con 600 y 400 | La meta se completa, 1.000 tokens entran a la bóveda y se activa el primer hito. |
| Creador | **Presentar evidencia** | La entrega se registra con su hash y el hito pasa a revisión. |
| Revisor | **Pedir subsanación** y revisar la nueva entrega del creador | La evidencia corregida incrementa la versión. La aprobación debe corresponder a esa versión. |
| Revisor | **Aprobar y liberar** en Ruta Clara | El primer pago libera 300 y activa el segundo hito. El segundo paga 700 y completa la campaña. |
| Aportante | **Objetar el hito** durante la ventana de objeción, cuando la campaña tiene árbitro | El hito entra en disputa y el pago queda bloqueado hasta la resolución. |
| Árbitro | **Autorizar el pago**, **Pedir subsanación** o **Cancelar y habilitar devoluciones** | La decisión abre el camino al pago, una corrección, o la devolución del saldo de la bóveda. |
| Aportantes | **Reclamar devolución**, cuando la campaña habilita el reembolso | Con 700 tokens restantes, A recibe 420 y B recibe 280. |
| Visitante | Abrir la ficha y revisar **Movimientos en Solana** | La propuesta, la evidencia y los recibos son visibles sin wallet. |

Ejecuta todos los flujos en un validador local con `npm run test:local --prefix scripts`, o elige un grupo con `npm run test:local --prefix scripts -- --scenario subsanacion`. Los grupos disponibles son `recaudacion`, `cierre`, `subsanacion`, `vencimiento`, `arbitraje` y `devoluciones`. En Docker, agrega `-- --scenario <grupo>` al comando de prueba anterior. Cada caso local inicia su propia campaña de prueba.

## Ideas y primera prueba de producto

### Mensaje para quienes construyen con IA

**Estado** · Lista para probar.

**Misión.** Next Milestone ayuda a desarrolladores y emprendedores a convertir ideas en proyectos financiables. Pueden construir con IA, presentar su propuesta, reunir aportes en Solana y recibir pagos a medida que demuestran sus avances.

**Frase para probar en la portada.** «Construye con IA. Financia por hitos.»

**Texto de apoyo.** «Presenta tu idea, reúne aportes y desbloquea cada pago con entregas verificables.»

**Botones.** «Crear campaña» y «Ver campaña de ejemplo».

**Visión a futuro.** «Un mercado abierto para quienes construyen con IA». Usar esta frase en el pitch como visión de producto.

**Validación en el piloto.** Mostrar la frase y el texto de apoyo antes de explicar el producto. Preguntar «¿Qué crees que puedes hacer en Next Milestone?». Registrar las respuestas en el [acta del piloto](docs/piloto-devnet.md#acta-de-verificación). Dar el mensaje por validado cuando los participantes expliquen con sus palabras que pueden publicar un proyecto y financiarlo por entregas verificables. Revisar la portada después de esa prueba.

**Mis ideas** guarda borradores privados en este navegador y precarga el editor al elegir **Convertir en campaña**. Los enlaces de trabajo del borrador quedan disponibles para que el equipo elija cuáles publicar en la evidencia. **Portafolio** permite consultar campañas verificadas por wallet y compartir una selección de hasta cinco campañas destacadas. La ficha muestra entregables, evidencia y recibos finalizados.

Los **pronósticos de hitos** se abren durante la ejecución, antes de la primera evidencia y del plazo original. Se registra una respuesta firmada por wallet e hito en Blob. La versión finalmente aprobada decide si la entrega fue puntual. Cada acierto vale un punto de prueba sin canje.

| Idea | Hipótesis | Evidencia disponible | Siguiente prueba | Estado |
|---|---|---|---|---|
| Mis ideas | Un equipo puede convertir una idea en una campaña pequeña. | El editor y los dos hitos ya funcionan en Devnet. | Tres equipos preparan una meta de 100, con 30 para documentación y flujos y 70 para un prototipo. Dos deben volver dentro de siete días y registrar un avance o preparar la siguiente entrega. | Lista para probar |
| Portafolio | Un entregable verificable ayuda a demostrar una capacidad profesional. | Ruta Clara tiene evidencias y pagos finalizados para los dos hitos. | Dos personas que buscan desarrolladores deben hallar una capacidad y abrir la evidencia que la respalda. | Lista para probar |
| Pronósticos | Un pronóstico motiva a volver por el resultado de un hito. | El programa registra la última versión aprobada y los plazos del hito. | Cinco participantes registran un pronóstico de prueba y se mide cuántos consultan el resultado. | Lista para probar |

Estados de seguimiento: **Capturada**, **Lista para probar**, **En prueba** y **Validada**. Anota el resultado de cada prueba antes de pasar una idea a **Validada**.

El ensayo técnico de [Bitácora Abierta](https://next-milestone-chi.vercel.app/campanas/DyVegP67jRmRyZ3xu8ZNHbhWN1rTXNGMusfgR2hHZieC) recibió 60 y 40 tokens de dos wallets. El primer hito se aprobó, liberó 30 tokens y activó el segundo hito con los 70 restantes. Cinco wallets de ensayo registraron tres respuestas «Sí» y dos «No». La entrega puntual otorgó tres puntos en total. Las pruebas con participantes reales siguen pendientes.

## Activar Devnet y el almacenamiento

El [Program ID de la compilación](https://explorer.solana.com/address/G5TYizzLmGWWbcEYhUgz8pdZupqgHKRkiKszz3UUPaHk?cluster=devnet) se configura también en `web/.env.example`. La web usa `web/public/devnet-idl.json`, generada con `anchor build`. Tras cambiar el programa, copia la IDL generada y valida la comparación de CI.

Despliega con una autoridad exclusiva de Devnet financiada con SOL de prueba. El keypair de programa debe coincidir con el Program ID. Usa un keypair de buffer aparte para poder reanudar el despliegue.

```bash
solana program deploy --url https://api.devnet.solana.com \
  --keypair "$DEVNET_PAYER" --program-id "$DEVNET_PROGRAM_KEYPAIR" \
  --buffer "$DEVNET_BUFFER" target/deploy/next_milestone.so

npm run provision:devnet --prefix scripts -- --wallet "$DEVNET_PAYER" \
  --recipient "$TEST_CONTRIBUTOR_A" --recipient "$TEST_CONTRIBUTOR_B"
```

Usa el `VITE_SOLANA_MINT` impreso en el proyecto de Vercel y vuelve a compilar la web. Para financiar otras wallets o repetir el aprovisionamiento usa `--mint <dirección>` con la misma autoridad. Cada wallet que firma también necesita SOL de Devnet para las comisiones.

Conecta un almacén público de Vercel Blob al proyecto `web/`. El servidor acepta `BLOB_READ_WRITE_TOKEN` o una conexión OIDC con `BLOB_STORE_ID` y `UPLOAD_CHALLENGE_SECRET`. Conserva esas credenciales en las variables privadas de Vercel. El navegador pide autorización firmando un mensaje vinculado a la campaña y sube el archivo directamente al almacén. Las Functions devuelven la URL y hash de los documentos que registra Solana.

El workflow **Verify Next Milestone** compila el programa, compara la IDL, ejecuta las pruebas y valida la web. Su ejecución manual desde `main` puede desplegar en Devnet con los secretos de pruebas `DEVNET_PAYER_KEYPAIR` y `DEVNET_PROGRAM_KEYPAIR`. Usa `test_mint` para conservar el mint de una ejecución anterior.

## Procedencia

El documento maestro de Next Milestone precede a Dev3Pack. Este repositorio contiene la implementación de la bóveda, la web y las pruebas realizadas con Codex y los SDK de Anchor, Solana y Vercel. Ruta Clara es una campaña ficticia en Devnet con video, propuesta y evidencias de ensayo.
