# Piloto de Next Milestone en Solana Devnet

El objetivo es que cuatro personas completen dos campañas desde la web y que un visitante pueda comprobar la evidencia y el dinero movilizado. Los ensayos de [Bitácora Abierta](https://next-milestone-chi.vercel.app/campanas/DyVegP67jRmRyZ3xu8ZNHbhWN1rTXNGMusfgR2hHZieC#hitos) y [Ruta Clara](https://next-milestone-chi.vercel.app/campanas/F1j88UmgtVTxpHLt3SoaKZoag8X2kAPgm6FiUgNtToKw#hitos) sirven de referencia. Registra los resultados del piloto con dos campañas nuevas.

## Preparación

Abre **Preparar wallets** desde el editor de la vista previa. Ingresa las cuatro direcciones públicas y elige si vas a fondear solo la campaña A o ambas. Registra los saldos que faltan. Los valores de SOL en pantalla son presupuestos sugeridos, y el coste de cada firma se ve en la wallet.

| Rol | Qué debe tener a mano |
|---|---|
| Equipo creador | Wallet propia en Devnet, SOL de prueba para crear dos campañas y sus cuentas, título, speech y MP4 de prueba de hasta 100 MB. |
| Revisor | Otra wallet de Devnet con SOL de prueba. Recibe los criterios de ambas entregas de la campaña A antes de aceptar el rol. |
| Aportante A | Wallet de Devnet con SOL de prueba y 90 tokens SPL de prueba para ambos recorridos. |
| Aportante B | Wallet de Devnet con SOL de prueba y 60 tokens SPL de prueba para ambos recorridos. |

1. El anfitrión comparte el enlace de Preview con el grupo y comprueba que todos pueden abrirlo. Cada persona firma desde su propia wallet, en un navegador compatible con su extensión. El visitante que verifica evidencia y pagos puede mantener la wallet desconectada.
2. Verifica que la vista previa muestra Solana Devnet, que la [IDL del programa](https://next-milestone-chi.vercel.app/devnet-idl.json) coincide con la versión desplegada y que `/api/uploads` de Preview devuelve `configured: true`. Registra únicamente direcciones públicas. Usa documentos y videos de prueba que el equipo acepte publicar.
3. Comprueba el saldo de SOL de cada firmante y el saldo en el mint SPL de prueba de los dos aportantes. Si la autoridad de prueba tiene que distribuir tokens, consulta el flujo `provision:devnet` en el [README](../README.md#activar-devnet-y-el-almacenamiento) y reutiliza el mint del proyecto. Confirma las firmas de aprovisionamiento antes de iniciar.
4. Desde la portada, un visitante abre **Ver campaña de ejemplo**, localiza el comprobante de pago del primer hito de Bitácora Abierta y abre la evidencia. El visitante comprueba ambos enlaces y explica con sus palabras qué falta para el próximo pago.

## Campaña A · Pago por hitos

1. La persona creadora guarda la idea en **Mis ideas** y elige **Convertir en campaña**. Adjunta el MP4 y prepara dos hitos, **Documentación y flujo** por **30** y **Prototipo funcional** por **70**. Especifica un criterio observable para cada entrega, designa a la persona revisora y publica la campaña de **100** tokens con siete días para cada entrega.
2. La persona aportante A firma un aporte de **60** y la B firma **40**. Al finalizar la segunda firma, verifica el primer hito **En ejecución**, el segundo pendiente y **100** tokens en la bóveda.
3. La persona creadora presenta la primera versión de la evidencia del hito 1. La revisora elige **Pedir subsanación**. La persona creadora sube la corrección y la revisora abre esa versión y elige **Aprobar y liberar**. Verifica **30** pagados, **70** en custodia y el hito 2 **En ejecución**.
4. La persona creadora entrega el prototipo con un enlace público y la revisora elige **Aprobar y liberar**. Verifica la campaña **Completada**, los dos hitos pagados, **100** transferidos a la wallet del equipo y **0** en la bóveda. Comprueba cada hash de evidencia y los dos comprobantes desde una sesión sin wallet conectada.

## Campaña B · Devoluciones por meta sin alcanzar

1. La misma persona creadora publica otra meta de **100** tokens con los mismos montos por hito y un cierre 30 minutos después de la publicación. A firma **30** y B firma **20**. Comprueba **50** en la bóveda y ningún hito activo.
2. Una vez vencido el plazo, comprueba en Solana que se alcanzó el cierre y elige **Finalizar recaudación**. Cada aportante vuelve a conectar la wallet que usó y elige **Reclamar devolución**.
3. Verifica **30** devueltos a A y **20** a B, **0** pagados al equipo y **0** en la bóveda. Cada participante debe ver que su reclamo ya se realizó y el resumen debe indicar **Devoluciones completadas**.

## Acta de verificación

| Si ocurre esto | Qué hacer antes de continuar |
|---|---|
| Falta SOL o SPL de prueba | Completa el faltante que indica **Preparar wallets** y vuelve a comprobar el saldo. |
| La persona cancela la firma | Revisa la acción y el monto con esa persona. El borrador sigue disponible para volver a intentar. |
| Hay firma, pero Solana aún confirma | Anota la firma y consulta Explorer antes de volver a enviar. Espera que se confirme o que el sistema declare vencida la firma. |
| Falla la carga de video | Revisa que sea un MP4 de hasta 100 MB, conserva el borrador y vuelve a seleccionar el archivo si cambiaste de pestaña o recargaste. |
| La evidencia cambió durante la revisión | Actualiza el hito, abre el documento de la versión actual y vuelve a verificarlo antes de aprobar. |

Al inicio de la sesión, muestra «Construye con IA. Financia por hitos.» y pregunta qué creen que pueden hacer con Next Milestone. Anota sus respuestas antes de explicar los pasos de cada rol.

Registra una fila por acción con la hora de Chile, la persona o el rol, la dirección de campaña y de bóveda, el resultado esperado y lo que observó la persona. Guarda los archivos del piloto en `target/piloto-devnet/`. Para cada firma, añade el enlace de Explorer con `cluster=devnet` y el slot de finalización.

| Acción y rol | Firma o enlace | Saldos antes y después | Versión y hash de evidencia | Ayuda solicitada y resultado |
|---|---|---|---|---|
| Publicación, cada aporte, cada evidencia, subsanación, cada pago, cierre y cada reclamo | | | | |

- Usa `getSignatureStatuses` con `searchTransactionHistory: true` y exige estado `finalized` con `err: null`. Abre también la transacción en Explorer y comprueba que pertenece a la campaña correcta. Ante un resultado ambiguo, consulta la firma antes de volver a intentar.
- Usa `getTokenAccountBalance` con `commitment: finalized` para la bóveda y las cuentas de tokens receptoras. Conciliar `aportado = pagado + devuelto + bóveda`. En la campaña A, espera bóveda **100 → 70 → 0**. En la campaña B, espera **50 → 20 → 0** si A reclama primero, o **50 → 30 → 0** si B lo hace primero.
- Para confirmar la evidencia, compara el SHA-256 del documento público con el hash registrado en el hito y verifica que la revisión y el pago correspondan a esa versión. La primera aprobación de A usa la versión 2 y la segunda usa la versión 1.
- Da el piloto por validado cuando las cuatro personas completen las dos campañas desde la web, los saldos concilien en Devnet y un visitante abra las evidencias y los dos pagos. Registra los pasos que requirieron ayuda y repite los que tuvieron bloqueos. Las validaciones de rechazo del pago anticipado, revisión obsoleta y reclamo duplicado se ejecutan en el validador local.
