import type { ReactNode } from 'react'

/**
 * Textos legales de la app (punto 5, 16/11/2026). SON BORRADORES: los redactó el equipo técnico para que un abogado
 * los revise antes de usarlos con empresas reales. Lo que va entre corchetes [ASÍ] son datos que faltan completar.
 *
 * ⚠️ Si cambia cualquier texto de «Términos» o «Privacidad», hay que:
 *   1. cambiar VERSION_TERMINOS aquí, y
 *   2. agregar esa misma versión en la tabla terminos_versiones (con una migración).
 * Desde ese momento todas las personas vuelven a ver la pantalla de aceptación en su siguiente ingreso.
 */
export const VERSION_TERMINOS = '2026-12-21-borrador'
export const ES_BORRADOR = VERSION_TERMINOS.endsWith('borrador')

// Datos del responsable: Walter Alonso Malpica León, persona natural con RUC (decisión del dueño, 21/12/2026). RUC dado por el dueño el 21/12/2026; domicilio dado por el dueño; el abogado confirma si coincide con el domicilio fiscal del RUC.
const AUTOR = 'Walter Alonso Malpica León'
const RUC = '10728945465'
const DOMICILIO = 'Bocanegra, Sector 5, Mz. G15, Callao, Perú'

export type Documento = 'privacidad' | 'terminos' | 'cookies' | 'licencias'
export const TITULOS: Record<Documento, string> = {
  privacidad: 'Política de privacidad',
  terminos: 'Términos y condiciones',
  cookies: 'Aviso de cookies y almacenamiento',
  licencias: 'Licencias de software libre',
}

function Parte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="legal-parte">
      <h3>{titulo}</h3>
      {children}
    </section>
  )
}

export function Privacidad() {
  return (
    <>
      <p className="legal-version">Versión {VERSION_TERMINOS}</p>
      <Parte titulo="1. Quién responde por tus datos">
        <p>
          Zenda.ia es una aplicación de gestión de seguridad y salud en el trabajo. Su titular y operador es {AUTOR}, persona natural con RUC {RUC}, con domicilio en {DOMICILIO} («nosotros»).
        </p>
        <p>
          La empresa donde trabajas (o que te contrató) decide qué datos tuyos se cargan en Zenda.ia y para qué: ella es la titular de ese banco de datos. Nosotros
          tratamos esos datos por encargo suyo, siguiendo sus instrucciones. Para los datos de tu cuenta de acceso y del uso de la aplicación, los responsables somos nosotros.
        </p>
      </Parte>
      <Parte titulo="2. Qué datos tratamos">
        <ul>
          <li><b>Identificación:</b> apellidos y nombres, tipo y número de documento de identidad.</li>
          <li><b>Datos laborales:</b> empresa, sede, área, puesto, rol en la aplicación, fecha de ingreso y, si corresponde, de cese. Si tu empresa lo marca, también si eres miembro del comité, brigadista o monitor de seguridad, o personal de dirección o de confianza.</li>
          <li><b>Contacto, solo si tú o tu empresa lo registran:</b> número de WhatsApp o teléfono de los miembros del equipo de seguridad.</li>
          <li><b>Inspecciones y seguimiento:</b> inspecciones, hallazgos, planes de acción, firmas (imagen de tu firma), fotos que adjuntas, entregas de equipos de protección, inspecciones de botiquines y extintores, y actividades del programa anual, con la fecha y la persona que las registró.</li>
          <li><b>Capacitaciones:</b> los exámenes que rindes, tus respuestas, tu nota, tus intentos y tu avance por tema.</li>
          <li><b>Elecciones del comité de seguridad:</b> si tu empresa las hace en la aplicación, tu número de documento (para votar una sola vez), tu voto y, si eres candidato, tu nombre y foto. El voto es secreto: la aplicación no muestra ni guarda quién votó por quién.</li>
          <li><b>Indicadores de seguridad:</b> cifras de la empresa o de la sede (horas trabajadas, accidentes, incidentes, días perdidos, enfermedades). Son cifras agregadas y no identifican a una persona.</li>
          <li><b>Documentos:</b> archivos PDF que tu empresa sube (procedimientos, políticas, registros). Pueden contener nombres u otros datos si tu empresa los incluyó.</li>
          <li><b>Ideas y comentarios</b> que envías a quien administra la plataforma.</li>
          <li><b>Acceso:</b> tu contraseña se guarda cifrada (nadie puede leerla), junto con la fecha de tus cambios de contraseña y los intentos de ingreso fallidos.</li>
          <li><b>Aceptación de estos textos:</b> qué versión aceptaste y cuándo.</li>
        </ul>
        <p>
          No pedimos tu correo personal. No tratamos datos biométricos. Las inspecciones de botiquines y las cifras de salud ocupacional se registran por equipo o por empresa, no por persona. La ubicación de tu equipo, si la autorizas para ver los sismos cercanos, se usa
          en tu navegador y no se guarda en nuestros servidores.
        </p>
      </Parte>
      <Parte titulo="3. Quién puede ver tus datos dentro de la aplicación">
        <ul>
          <li><b>Administrador de empresa:</b> los datos de toda su empresa.</li>
          <li><b>Administrador de sede y gestor (equipo de seguridad):</b> los datos de su sede o sedes.</li>
          <li><b>Usuario gestor:</b> consulta indicadores y documentos compartidos según lo que el administrador le habilite.</li>
          <li><b>Usuario (trabajador):</b> solo lo suyo: sus planes de acción, sus capacitaciones y lo que se le comparta.</li>
          <li><b>Titular de la plataforma ({AUTOR}):</b> puede ver las empresas registradas, crear cuentas, dar contraseñas iniciales y dar soporte. También puede «ver como» otra persona, en modo de solo lectura y sin poder cambiar nada, para comprobar lo que esa persona ve; cada uso queda registrado con fecha y persona. No lo usamos para otro fin.</li>
          <li><b>Cualquier persona con un enlace público:</b> los documentos que tu empresa marque como públicos pueden leerse, sin descarga, con el código QR o enlace de la empresa; y el enlace de votación de elecciones solo recibe el número de documento de quien vota.</li>
        </ul>
        <p>La separación entre empresas y entre sedes la controla la base de datos, no solo la pantalla.</p>
      </Parte>
      <Parte titulo="4. Para qué los usamos">
        <ul>
          <li>Darte acceso seguro a la aplicación y mostrarte solo lo que te corresponde según tu empresa, sede y rol.</li>
          <li>Que tu empresa cumpla sus obligaciones de seguridad y salud en el trabajo (Ley N.° 29783 y su reglamento): inspecciones, planes de acción, entrega de equipos, capacitaciones, programa anual, estadísticas y elecciones del comité.</li>
          <li>Dejar constancia de quién hizo cada registro y cuándo.</li>
          <li>Mantener la seguridad del servicio, dar soporte y atender tus consultas o reclamos.</li>
        </ul>
        <p>No usamos tus datos para publicidad, no los vendemos y no elaboramos perfiles comerciales.</p>
      </Parte>
      <Parte titulo="5. Con qué base legal">
        <p>
          El tratamiento es necesario para la relación laboral o contractual que tienes con tu empresa y para que esta cumpla obligaciones legales; por eso la ley no exige
          pedir tu consentimiento para esos fines (Ley N.° 29733, artículo 14). Para lo demás (por ejemplo, tu número de WhatsApp o tu foto como candidato) se usa tu consentimiento, que puedes retirar.
        </p>
      </Parte>
      <Parte titulo="6. Quién más recibe los datos y dónde se guardan">
        <p>Usamos proveedores que prestan la infraestructura. Actúan por encargo nuestro y no pueden usar los datos para otra cosa:</p>
        <ul>
          <li><b>Base de datos, archivos y acceso:</b> Supabase Inc. (Estados Unidos), con servidores en São Paulo, Brasil.</li>
          <li><b>Alojamiento de la aplicación web:</b> Vercel Inc. (Estados Unidos).</li>
          <li><b>Mapa de sismos:</b> las imágenes del mapa se piden a Esri (Estados Unidos); ese pedido lleva la dirección IP de tu equipo, como cualquier visita a una página web. Los datos de sismos vienen de fuentes públicas.</li>
        </ul>
        <p>
          Esto significa que tus datos salen del Perú (flujo transfronterizo) hacia Brasil y Estados Unidos. Lo hacemos solo con proveedores que se comprometen por contrato a proteger los datos y a no usarlos
          para otros fines, como pide la Ley N.° 29733 y su reglamento, y limitamos lo que se envía a lo necesario para prestar el servicio.
        </p>
        <p>Fuera de esos proveedores, solo entregamos datos si una autoridad competente lo ordena conforme a ley.</p>
      </Parte>
      <Parte titulo="7. Cuánto tiempo los conservamos">
        <p>
          Mientras el contrato de tu empresa esté vigente y por los plazos que la ley exige para los registros de seguridad y salud en el trabajo, que son responsabilidad de tu empresa (la norma pide conservar ciertos registros hasta por 10 o 20 años). Los registros de intentos de ingreso se borran solos a los 90 días. Cuando el contrato de una empresa termina, le entregamos una copia de sus datos y los borramos de la aplicación a los 60 días, salvo que la ley nos obligue a conservarlos. Cuando una empresa deja el servicio, sus datos se le entregan y se borran en el plazo que se acuerde en su contrato.
        </p>
      </Parte>
      <Parte titulo="8. Cómo los protegemos">
        <ul>
          <li>Cada empresa ve solo sus datos, y dentro de ella cada persona ve solo lo de su sede y su rol.</li>
          <li>Conexión cifrada, contraseñas cifradas, bloqueo tras varios intentos fallidos y cambio obligatorio de la contraseña inicial.</li>
          <li>Queda registro de quién crea, cambia o anula cada dato.</li>
          <li>Las versiones publicadas de los formatos no se pueden modificar ni borrar.</li>
        </ul>
        <p>Si ocurriera un incidente de seguridad que afecte tus datos, avisaremos a tu empresa y a la autoridad en los plazos que fija la ley.</p>
      </Parte>
      <Parte titulo="9. Tus derechos">
        <p>
          Puedes pedir acceso a tus datos, que se corrijan, que se eliminen o que se dejen de usar, oponerte a un tratamiento y pedir que te los entreguen en un formato
          que puedas llevar a otro servicio (derechos de acceso, rectificación, cancelación, oposición y portabilidad).
        </p>
        <p>
          Pídelo al administrador de tu empresa, desde «Reclamos y consultas» en el menú Perfil de la aplicación, o por escrito a {AUTOR}, en {DOMICILIO}. Responderemos en los plazos de ley. Si no quedas conforme, puedes reclamar ante la Autoridad Nacional de
          Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.
        </p>
      </Parte>
      <Parte titulo="10. Menores de edad">
        <p>Zenda.ia es una herramienta de trabajo y no está dirigida a menores de 18 años.</p>
      </Parte>
      <Parte titulo="11. Cambios">
        <p>Si cambiamos esta política, la aplicación te mostrará la nueva versión y te pedirá aceptarla antes de seguir.</p>
      </Parte>
      <p className="nota">
        Normas de referencia: Ley N.° 29733 de Protección de Datos Personales y su Reglamento (Decreto Supremo N.° 016-2024-JUS); Ley N.° 29783 de Seguridad y Salud en el Trabajo.
      </p>
    </>
  )
}

export function Terminos() {
  return (
    <>
      <p className="legal-version">Versión {VERSION_TERMINOS}</p>
      <Parte titulo="1. Qué es Zenda.ia">
        <p>
          Zenda.ia es una aplicación para gestionar la seguridad y salud en el trabajo: inspecciones, hallazgos y planes de acción, formatos y activos, programa anual, equipos de
          protección, botiquines, capacitaciones y exámenes, documentos, estadísticas, elecciones del comité de seguridad y avisos de sismos. La ofrece {AUTOR}, persona natural con RUC {RUC}.
          Tu empresa la contrató y te dio una cuenta para usarla en tu trabajo.
        </p>
      </Parte>
      <Parte titulo="2. Tu cuenta y tu rol">
        <ul>
          <li>Tu cuenta es personal. No la prestes ni compartas tu contraseña: lo que se registre con tu cuenta queda a tu nombre.</li>
          <li>Cambia la contraseña inicial en tu primer ingreso y avisa a tu administrador si crees que alguien más la conoce.</li>
          <li>Tu rol (administrador de empresa, administrador de sede, gestor, usuario gestor o usuario) decide qué ves y qué puedes hacer. Tu administrador puede darte una contraseña nueva, cambiar tu rol o inhabilitar tu cuenta cuando dejas la empresa.</li>
          <li>El titular de la plataforma puede crear cuentas, dar contraseñas iniciales, dar soporte y mirar la aplicación «como» otra persona, solo para ver y sin poder cambiar nada.</li>
        </ul>
      </Parte>
      <Parte titulo="3. Uso correcto">
        <ul>
          <li>Registra información verdadera. Una inspección, una firma, un examen o un cierre de plan falsos pueden poner en riesgo a personas y tener consecuencias legales para ti y tu empresa.</li>
          <li>Usa la aplicación solo para el trabajo de tu empresa. No intentes ver datos de otras empresas o sedes, ni saltarte los controles de acceso.</li>
          <li>No subas fotos, documentos ni textos ajenos al trabajo, ofensivos o con datos personales innecesarios de otras personas. Quien sube un documento responde de que puede compartirlo.</li>
          <li>Los exámenes se rinden personalmente y sin ayuda ajena, salvo que tu empresa indique otra cosa.</li>
        </ul>
      </Parte>
      <Parte titulo="4. Tu firma y tu voto en la aplicación">
        <p>
          Cuando firmas una inspección o confirmas una entrega dentro de la aplicación, ese registro queda hecho con tu cuenta personal y a tu nombre, y expresa tu conformidad con él.
          Es un registro interno de la aplicación: no es una firma digital en el sentido de la Ley N.° 27269 ni reemplaza una firma que la ley o tu empresa exijan por otro medio.
        </p>
        <p>
          En las elecciones del comité de seguridad, la aplicación solo registra los votos y los conteos según las reglas que fijó tu empresa. La validez de la elección y el padrón son responsabilidad de tu empresa y de su junta electoral, no de la aplicación.
        </p>
      </Parte>
      <Parte titulo="5. Lo que la aplicación no hace">
        <ul>
          <li>Zenda.ia ayuda a registrar y dar seguimiento; no reemplaza el criterio de las personas ni las obligaciones legales de tu empresa en seguridad y salud en el trabajo. Los cálculos de índices de seguridad y las fechas de vencimiento son una ayuda: tu empresa debe verificarlos.</li>
          <li>Los avisos de sismos usan datos públicos de terceros y son informativos: pueden llegar con demora o no llegar. No son un sistema de alerta temprana. Ante un sismo, sigue el plan de emergencia de tu empresa.</li>
          <li>Sin señal puedes llenar inspecciones, pero se guardan en tu equipo hasta que vuelva la conexión; si borras los datos del navegador antes, se pierden.</li>
        </ul>
      </Parte>
      <Parte titulo="6. Servicio, soporte, disponibilidad y responsabilidad">
        <ul>
          <li><b>Cómo se ofrece:</b> la aplicación se pone a disposición de las empresas por periodos mensuales, mediante un contrato con cada una. La empresa usa la aplicación; no recibe el software ni la plataforma, que siguen siendo de {AUTOR}.</li>
          <li><b>Soporte:</b> mientras el contrato esté vigente, el soporte para resolver dudas y fallas está incluido, sin costo adicional.</li>
          <li><b>Mejoras:</b> si una empresa pide funciones nuevas o cambios a su medida, se consideran adicionales y se acuerdan aparte, con su precio.</li>
          <li><b>Disponibilidad:</b> trabajamos para que el servicio esté disponible y los datos seguros, pero puede haber interrupciones por mantenimiento o por fallas de terceros.</li>
          <li><b>Responsabilidad:</b> no respondemos por decisiones que tu empresa tome usando la aplicación, ni por daños indirectos (por ejemplo, multas, lucro cesante o pérdida de oportunidades). Frente a la empresa que contrató el servicio, nuestra responsabilidad total se limita a lo que esa empresa pagó en los 12 meses anteriores al hecho, salvo dolo o culpa grave. Los detalles están en el contrato firmado con ella.</li>
        </ul>
      </Parte>
      <Parte titulo="7. Propiedad">
        <p>
          La aplicación, su marca y su diseño pertenecen a {AUTOR}. Los datos que tu empresa carga son de tu empresa. La aplicación usa programas de software libre de
          terceros; sus licencias están en «Licencias de software libre».
        </p>
      </Parte>
      <Parte titulo="8. Datos personales">
        <p>El tratamiento de tus datos se explica en la «Política de privacidad», que forma parte de estos términos.</p>
      </Parte>
      <Parte titulo="9. Cambios y fin del uso">
        <p>
          Si cambiamos estos términos, la aplicación te mostrará la nueva versión y te pedirá aceptarla. Podemos suspender una cuenta o una empresa que incumpla estos términos, avisando a la empresa.
          Si no estás de acuerdo con los términos no podrás usar la aplicación; coméntalo con tu administrador.
        </p>
      </Parte>
      <Parte titulo="10. Ley aplicable y reclamos">
        <p>
          Estos términos se rigen por las leyes del Perú. Consultas y reclamos: desde la aplicación, en «Reclamos y consultas» del menú Perfil (recibirás un número de seguimiento y la respuesta), o por escrito a {AUTOR}, en {DOMICILIO}.
        </p>
      </Parte>
      <p className="nota">Zenda.ia © 2026 {AUTOR}.</p>
    </>
  )
}

export function Cookies() {
  return (
    <>
      <Parte titulo="Qué guardamos en tu navegador">
        <p>
          Zenda.ia <b>no usa cookies de publicidad ni de seguimiento</b>, y no comparte tu navegación con redes sociales ni con servicios de estadísticas. Solo guarda en tu
          navegador lo necesario para funcionar:
        </p>
        <ul>
          <li><b>Tu sesión:</b> para que no tengas que ingresar en cada pantalla. Se borra al cerrar sesión.</li>
          <li><b>Tu perfil básico</b> (nombre, empresa, sedes y permisos; no tu documento): para abrir la aplicación cuando no hay señal.</li>
          <li><b>Tus preferencias:</b> tema claro u oscuro, sede elegida y filtros de algunas listas.</li>
          <li><b>Inspecciones sin señal:</b> los formatos y lo que llenas sin conexión, hasta que se envía.</li>
          <li><b>La ubicación para sismos</b>, solo si la autorizas o la eliges a mano.</li>
          <li><b>Una copia de la aplicación</b> para que abra rápido y funcione instalada en tu equipo.</li>
          <li><b>Que ya viste este aviso</b>, para no mostrarlo otra vez.</li>
        </ul>
        <p>
          Como todo esto es indispensable para prestar el servicio, no requiere tu consentimiento y no hay nada opcional que aceptar o rechazar. Si un día agregamos algo
          que no sea indispensable, te pediremos permiso antes.
        </p>
      </Parte>
      <Parte titulo="Cómo borrarlo">
        <p>
          Al cerrar sesión se borra tu sesión y tu perfil. Para borrar todo lo demás, usa la opción «Borrar datos del sitio» de tu navegador. Ojo: si tienes inspecciones
          sin enviar, se perderán.
        </p>
      </Parte>
      <Parte titulo="Terceros">
        <p>El mapa de sismos pide sus imágenes a Esri; ese pedido incluye la dirección IP de tu equipo. No se le envía ningún dato de tu cuenta.</p>
      </Parte>
    </>
  )
}
