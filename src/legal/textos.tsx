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
export const VERSION_TERMINOS = '2026-11-16-borrador'
export const ES_BORRADOR = VERSION_TERMINOS.endsWith('borrador')

// Datos del responsable. Se completan cuando el dueño los entregue; no inventar ninguno.
const RAZON_SOCIAL = '[RAZÓN SOCIAL DE LA EMPRESA DUEÑA DE ZENDA.IA]'
const RUC = '[RUC]'
const DOMICILIO = '[DOMICILIO LEGAL]'
const CORREO = '[CORREO DE CONTACTO PARA DATOS PERSONALES]'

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
          Zenda.ia es una aplicación de gestión de seguridad y salud en el trabajo operada por {RAZON_SOCIAL}, RUC {RUC}, con domicilio en {DOMICILIO} («nosotros»).
        </p>
        <p>
          La empresa donde trabajas (o que te contrató) decide qué datos tuyos se cargan en Zenda.ia y para qué: ella es la titular de ese banco de datos. Nosotros
          tratamos esos datos por encargo suyo, siguiendo sus instrucciones. Para los datos de tu cuenta de acceso y del uso de la aplicación, los responsables somos nosotros.
        </p>
      </Parte>
      <Parte titulo="2. Qué datos tratamos">
        <ul>
          <li><b>Identificación:</b> apellidos y nombres, tipo y número de documento de identidad.</li>
          <li><b>Datos laborales:</b> empresa, sede, área, puesto, rol en la aplicación, fecha de ingreso y, si corresponde, de cese.</li>
          <li><b>Contacto, solo si tú o tu empresa lo registran:</b> número de WhatsApp o teléfono de los miembros del equipo de seguridad.</li>
          <li><b>Lo que haces en la aplicación:</b> inspecciones, hallazgos, planes de acción, firmas (imagen de tu firma), fotos que adjuntas, entregas de equipos de protección y actividades del programa anual, con la fecha y la persona que las registró.</li>
          <li><b>Acceso:</b> tu contraseña se guarda cifrada (nadie puede leerla), junto con la fecha de tus cambios de contraseña y los intentos de ingreso fallidos.</li>
          <li><b>Aceptación de estos textos:</b> qué versión aceptaste y cuándo.</li>
        </ul>
        <p>No pedimos tu correo personal. No tratamos datos de salud ni datos biométricos. La ubicación de tu equipo, si la autorizas para ver los sismos cercanos, se usa en tu navegador y no se guarda en nuestros servidores.</p>
      </Parte>
      <Parte titulo="3. Para qué los usamos">
        <ul>
          <li>Darte acceso seguro a la aplicación y mostrarte solo lo que te corresponde según tu empresa, sede y rol.</li>
          <li>Que tu empresa cumpla sus obligaciones de seguridad y salud en el trabajo (Ley N.° 29783 y su reglamento): registros de inspecciones, planes de acción, entrega de equipos y programa anual.</li>
          <li>Dejar constancia de quién hizo cada registro y cuándo.</li>
          <li>Mantener la seguridad del servicio y atender tus consultas o reclamos.</li>
        </ul>
        <p>No usamos tus datos para publicidad, no los vendemos y no elaboramos perfiles comerciales.</p>
      </Parte>
      <Parte titulo="4. Con qué base legal">
        <p>
          El tratamiento es necesario para la relación laboral o contractual que tienes con tu empresa y para que esta cumpla obligaciones legales; por eso la ley no exige
          pedir tu consentimiento para esos fines (Ley N.° 29733, artículo 14). Para lo demás (por ejemplo, tu número de WhatsApp) se usa tu consentimiento, que puedes retirar.
        </p>
      </Parte>
      <Parte titulo="5. Quién más recibe los datos y dónde se guardan">
        <p>Usamos proveedores que prestan la infraestructura. Actúan por encargo nuestro y no pueden usar los datos para otra cosa:</p>
        <ul>
          <li><b>Base de datos, archivos y acceso:</b> Supabase Inc. (Estados Unidos), con servidores en São Paulo, Brasil.</li>
          <li><b>Alojamiento de la aplicación web:</b> Vercel Inc. (Estados Unidos).</li>
          <li><b>Mapa de sismos:</b> las imágenes del mapa se piden a Esri (Estados Unidos); ese pedido lleva la dirección IP de tu equipo, como cualquier visita a una página web. Los datos de sismos vienen de fuentes públicas.</li>
        </ul>
        <p>
          Esto significa que tus datos salen del Perú (flujo transfronterizo) hacia Brasil y Estados Unidos. [EL ABOGADO DEBE CONFIRMAR LAS GARANTÍAS CONTRACTUALES Y LA COMUNICACIÓN A LA
          AUTORIDAD NACIONAL DE PROTECCIÓN DE DATOS PERSONALES.]
        </p>
        <p>Fuera de esos proveedores, solo entregamos datos si una autoridad competente lo ordena conforme a ley.</p>
      </Parte>
      <Parte titulo="6. Cuánto tiempo los conservamos">
        <p>
          Mientras tu empresa use Zenda.ia y por los plazos que la ley exige para los registros de seguridad y salud en el trabajo. [EL ABOGADO DEBE FIJAR LOS PLAZOS:
          la norma de SST pide conservar ciertos registros hasta por 10 o 20 años.] Los registros de intentos de ingreso se borran solos a los 90 días.
        </p>
      </Parte>
      <Parte titulo="7. Cómo los protegemos">
        <ul>
          <li>Cada empresa ve solo sus datos, y dentro de ella cada persona ve solo lo de su sede y su rol; lo controla la base de datos, no solo la pantalla.</li>
          <li>Conexión cifrada, contraseñas cifradas, bloqueo tras varios intentos fallidos y cambio obligatorio de la contraseña inicial.</li>
          <li>Queda registro de quién crea, cambia o anula cada dato.</li>
        </ul>
        <p>Si ocurriera un incidente de seguridad que afecte tus datos, avisaremos a tu empresa y a la autoridad en los plazos que fija la ley.</p>
      </Parte>
      <Parte titulo="8. Tus derechos">
        <p>
          Puedes pedir acceso a tus datos, que se corrijan, que se eliminen o que se dejen de usar, oponerte a un tratamiento y pedir que te los entreguen en un formato
          que puedas llevar a otro servicio (derechos de acceso, rectificación, cancelación, oposición y portabilidad).
        </p>
        <p>
          Escribe a {CORREO} o pídelo al administrador de tu empresa. Responderemos en los plazos de ley. Si no quedas conforme, puedes reclamar ante la Autoridad Nacional de
          Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.
        </p>
      </Parte>
      <Parte titulo="9. Menores de edad">
        <p>Zenda.ia es una herramienta de trabajo y no está dirigida a menores de 18 años.</p>
      </Parte>
      <Parte titulo="10. Cambios">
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
          Zenda.ia es una aplicación para gestionar la seguridad y salud en el trabajo: inspecciones, planes de acción, programa anual, equipos de protección y avisos de sismos.
          La opera {RAZON_SOCIAL}, RUC {RUC}. Tu empresa la contrató y te dio una cuenta para usarla en tu trabajo.
        </p>
      </Parte>
      <Parte titulo="2. Tu cuenta">
        <ul>
          <li>Tu cuenta es personal. No la prestes ni compartas tu contraseña: lo que se registre con tu cuenta queda a tu nombre.</li>
          <li>Cambia la contraseña inicial en tu primer ingreso y avisa a tu administrador si crees que alguien más la conoce.</li>
          <li>Tu administrador puede darte una contraseña nueva, cambiar tu rol o inhabilitar tu cuenta cuando dejas la empresa.</li>
        </ul>
      </Parte>
      <Parte titulo="3. Uso correcto">
        <ul>
          <li>Registra información verdadera. Una inspección, una firma o un cierre de plan falsos pueden poner en riesgo a personas y tener consecuencias legales para ti y tu empresa.</li>
          <li>Usa la aplicación solo para el trabajo de tu empresa. No intentes ver datos de otras empresas o sedes, ni saltarte los controles de acceso.</li>
          <li>No subas fotos ni textos ajenos al trabajo, ofensivos o con datos personales innecesarios de otras personas.</li>
        </ul>
      </Parte>
      <Parte titulo="4. Tu firma en la aplicación">
        <p>
          Cuando firmas una inspección o confirmas una entrega dentro de la aplicación, aceptas que esa firma, hecha con tu cuenta personal, te identifica y expresa tu
          conformidad con ese registro. [EL ABOGADO DEBE CONFIRMAR EL VALOR LEGAL DE ESTA FIRMA SEGÚN LA LEY N.° 27269 DE FIRMAS Y CERTIFICADOS DIGITALES.]
        </p>
      </Parte>
      <Parte titulo="5. Lo que la aplicación no hace">
        <ul>
          <li>Zenda.ia ayuda a registrar y dar seguimiento; no reemplaza el criterio de las personas ni las obligaciones legales de tu empresa en seguridad y salud en el trabajo.</li>
          <li>Los avisos de sismos usan datos públicos de terceros y son informativos: pueden llegar con demora o no llegar. No son un sistema de alerta temprana. Ante un sismo, sigue el plan de emergencia de tu empresa.</li>
          <li>Sin señal puedes llenar inspecciones, pero se guardan en tu equipo hasta que vuelva la conexión; si borras los datos del navegador antes, se pierden.</li>
        </ul>
      </Parte>
      <Parte titulo="6. Disponibilidad y responsabilidad">
        <p>
          Trabajamos para que el servicio esté disponible y los datos seguros, pero puede haber interrupciones por mantenimiento o por fallas de terceros. Las condiciones
          de servicio, soporte y responsabilidad frente a tu empresa están en el contrato firmado con ella. [EL ABOGADO DEBE REDACTAR LOS LÍMITES DE RESPONSABILIDAD.]
        </p>
      </Parte>
      <Parte titulo="7. Propiedad">
        <p>
          La aplicación, su marca y su diseño pertenecen a {RAZON_SOCIAL}. Los datos que tu empresa carga son de tu empresa. La aplicación usa programas de software libre de
          terceros; sus licencias están en «Licencias de software libre».
        </p>
      </Parte>
      <Parte titulo="8. Datos personales">
        <p>El tratamiento de tus datos se explica en la «Política de privacidad», que forma parte de estos términos.</p>
      </Parte>
      <Parte titulo="9. Cambios y fin del uso">
        <p>
          Si cambiamos estos términos, la aplicación te mostrará la nueva versión y te pedirá aceptarla. Podemos suspender una cuenta que incumpla estos términos, avisando a tu empresa.
          Si no estás de acuerdo con los términos no podrás usar la aplicación; coméntalo con tu administrador.
        </p>
      </Parte>
      <Parte titulo="10. Ley aplicable y reclamos">
        <p>
          Estos términos se rigen por las leyes del Perú. Consultas y reclamos: {CORREO}. [EL ABOGADO DEBE DEFINIR EL FUERO O ARBITRAJE Y SI CORRESPONDE UN LIBRO DE
          RECLAMACIONES VIRTUAL SEGÚN EL CÓDIGO DE PROTECCIÓN Y DEFENSA DEL CONSUMIDOR, LEY N.° 29571.]
        </p>
      </Parte>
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
