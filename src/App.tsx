import { Esqueleto } from './Esqueleto'
import { Building2, CircleCheck, Download, Menu, ShieldCheck, Smartphone } from 'lucide-react'
import { type ReactNode, Suspense, lazy, useEffect, useState } from 'react'
import { Activos } from './activos/Activos'
import { CambioContrasena } from './CambioContrasena'
import { Carga } from './carga/Carga'
import { DetalleEmpresa } from './empresas/DetalleEmpresa'
import { crearEmpresa } from './empresas/datos'
import { FormFicha } from './empresas/FormFicha'
import { Editor } from './formatos/Editor'
import { Formatos, type Rutas } from './formatos/Formatos'
import { ListaEmpresas } from './empresas/ListaEmpresas'
import { useInstall, useOnline } from './hooks'
import { Condiciones } from './condiciones/Condiciones'
import { Hallazgos } from './hallazgos/Hallazgos'
import { MisActividades } from './passt/MisActividades'
import { ProgramaAnual } from './passt/Programa'
import { Programas } from './passt/Programas'
import { AvancePasst } from './inicio/AvancePasst'
import { Campana } from './inicio/Campana'
import { Emergencias } from './inicio/Emergencias'
import { MisHallazgos } from './inicio/MisHallazgos'
import { PendientesMes } from './inicio/PendientesMes'
import { Ingreso } from './Ingreso'
import { pedirPersistencia } from './inspecciones/almacen'
import { useSincronizacion } from './inspecciones/campo'
import { Avance } from './inspecciones/Avance'
import { DetalleInspeccion } from './inspecciones/Detalle'
import { type Avisos, useAvisos } from './inicio/avisos'
import { Aceptacion, AvisoCookies, PaginaLegal, PieLegal, esDocumentoLegal } from './legal/Legal'
import { espacioLleno, useUso } from './inspecciones/ayudas'
import { Inspecciones } from './inspecciones/Inspecciones'
import { TipoInspeccion } from './inspecciones/TipoInspeccion'
import { BombasIncendio } from './inspecciones/BombasIncendio'
import { Llenar } from './inspecciones/Llenar'
import { MisFirmas } from './inspecciones/MisFirmas'
import { Logo } from './marca/Logo'
import { MenuLateral } from './MenuLateral'
import { LogoBarra } from './marca/LogoBarra'
import { InfoEmpresa, MenuPerfil, MiInformacion } from './perfil/Perfil'
import { AvisoVerComo } from './perfil/VerComo'
import { Ideas } from './ideas/Ideas'
import { Reclamos } from './reclamos/Reclamos'
import { SalidaArchivo } from './salida'
import { TarjetaPapel } from './papel/Papel'
import { BotonIdea } from './ideas/EnviarIdea'
import { ir, useRuta, atras, reemplazar } from './ruta'
import { elegirSede, useSedeActiva, validarSede } from './sedeActiva'
import { type Perfil, esAdminDeEmpresa, puede, useSesion } from './sesion'
import { EquipoSst } from './equipo/EquipoSst'
import { Capacitaciones } from './capacitaciones/Capacitaciones'
import { Documentos, veDocumentos } from './documentos/Documentos'
import { DocumentosPublicos } from './documentos/Publicos'
import { DocumentosCompartidos } from './documentos/Compartidos'
import { Estadisticas } from './estadisticas/Estadisticas'
import { FechaHoy } from './inicio/FechaHoy'
import { GestionEpp } from './epp/GestionEpp'
import { Solicitudes } from './solicitudes/Solicitudes'
import { Intentos } from './usuarios/Intentos'
import { Listas } from './usuarios/Listas'
import { Usuarios } from './usuarios/Usuarios'
import { ComiteSst } from './csst/Comite'
import { TarjetaVotacion, VotoEnlace } from './csst/Votar'

function Install() {
  const { state, install } = useInstall()

  if (state === 'installed') {
    return (
      <p className="install-note">
        <CircleCheck size={18} aria-hidden="true" /> Instalada en este equipo
      </p>
    )
  }
  if (state === 'available') {
    return (
      <button className="install" type="button" onClick={install}>
        <Download size={20} aria-hidden="true" /> Instalar en este equipo
      </button>
    )
  }
  return (
    <p className="install-note">
      <Smartphone size={18} aria-hidden="true" />
      {state === 'ios'
        ? 'Para instalar: botón Compartir → “Agregar a inicio”.'
        : 'Para instalar: menú del navegador → “Instalar aplicación”.'}
    </p>
  )
}

/**
 * Nombre para el saludo (revisión de diseño, obs. 4): CRC guarda «APELLIDOS, Nombres»; se toma el primer nombre
 * (lo que va después de la coma) y, si viene todo en mayúsculas, se escribe con mayúscula inicial.
 */
function nombreCorto(apellidosNombres: string) {
  const [antes, despues] = apellidosNombres.split(',')
  const primero = (despues ?? antes).trim().split(/\s+/)[0] ?? ''
  return primero === primero.toLocaleUpperCase('es') ? primero.charAt(0) + primero.slice(1).toLocaleLowerCase('es') : primero
}

function Inicio({ perfil, online }: { perfil: Perfil; online: boolean }) {
  return (
    <>
      <h1 className="saludo">Hola, {nombreCorto(perfil.apellidosNombres)}</h1>
      <FechaHoy />
      {/* Elección del Comité de SST abierta (17/12/2026): la cédula aparece aquí a quien está en el padrón. */}
      {perfil.empresaId && <TarjetaVotacion online={online} />}

      {esEquipoSso(perfil) && perfil.empresaId && <AvancePasst empresaId={perfil.empresaId} online={online} />}
      {/* Las tarjetas de resumen van juntas en una cuadrícula que se reparte sola, sin huecos (05/11/2026). */}
      <div className="inicio-tarjetas">
        {esEquipoSso(perfil) && perfil.empresaId && <PendientesMes empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />}

        {/* Quien no es del equipo SSO ve primero a quién acudir (etapa 4, 04/11/2026). */}
        {!esEquipoSso(perfil) && perfil.empresaId && <EquipoSst inicio online={online} />}

        {/* Mis hallazgos por cerrar (pedido del dueño, 29/10/2026). */}
        {perfil.empresaId && <MisHallazgos empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />}

        {/* Papel que se ahorra con lo que CRC digitaliza (pedido del dueño, 17/11/2026). */}
        {(perfil.empresaId || perfil.esDueno) && <TarjetaPapel online={online} />}
      </div>

      {/* Alerta de sismos — Perú (pedido del dueño, 29/10/2026). */}
      <Suspense fallback={null}>
        <AlertaSismos online={online} />
      </Suspense>

      {/* Lo último del inicio: cómo instalar la aplicación (pedido del dueño, 30/10/2026). */}
      <Install />
    </>
  )
}

// El mapa de sismos (Leaflet) se carga aparte, para que el inicio abra rápido.
const AlertaSismos = lazy(() => import('./inicio/AlertaSismos'))

/** Barra superior compacta de las pantallas de gestión. */
function Barra({ perfil, avisos, online }: { perfil: Perfil; avisos: Avisos; online: boolean }) {
  const [menu, setMenu] = useState(false)
  return (
    <header className="barra">
      {/* Las tres líneas abren el menú lateral (Inicio, Programa anual de SST, Inspecciones y Formatos) (pedido del dueño, 29/10/2026). */}
      <button className="barra-menu" type="button" aria-label="Abrir el menú" aria-expanded={menu} onClick={() => setMenu(true)}>
        <Menu size={22} aria-hidden="true" />
      </button>
      <MenuLateral perfil={perfil} equipoSso={esEquipoSso(perfil)} online={online} abierto={menu} onCerrar={() => setMenu(false)} />
      <button className="barra-marca" type="button" onClick={() => ir('/')} title="Ir al inicio">
        <LogoBarra perfil={perfil} />
      </button>
      {/* Conexión junto al logo (revisión de diseño, obs. 2): luz verde con señal, roja sin señal. */}
      <span className="conexion" data-online={online} role="status" title={online ? 'En línea' : 'Modo sin conexión'}>
        <span className="conexion-luz" aria-hidden="true" />
        <span className="conexion-texto">{online ? 'En línea' : 'Modo sin conexión'}</span>
      </span>
      <nav aria-label="Secciones">
        {perfil.esDueno && (
          <button type="button" onClick={() => ir('/empresas')} title="Empresas">
            <Building2 size={18} aria-hidden="true" /> <span>Empresas</span>
          </button>
        )}
        {perfil.esDueno && (
          <button type="button" onClick={() => ir('/intentos')} title="Intentos">
            <ShieldCheck size={18} aria-hidden="true" /> <span>Intentos</span>
          </button>
        )}
        <BotonIdea perfil={perfil} online={online} />
        <SelectorSede perfil={perfil} />
        <Emergencias />
        {perfil.empresaId && <Campana avisos={avisos} resuelve={puede(perfil, 'solicitudes.resolver')} />}
        <MenuPerfil perfil={perfil} />
      </nav>
    </header>
  )
}

/**
 * Selector de sede de la barra: solo sale si la cuenta tiene más de una sede. El administrador general elige «Todas las sedes» o una;
 * las demás cuentas con varias sedes, «Todas mis sedes» o una de las suyas. Lo elegido filtra las listas de la pantalla.
 */
function SelectorSede({ perfil }: { perfil: Perfil }) {
  const elegida = useSedeActiva()
  const ids = perfil.sedes.map((s) => s.id).join(',')
  useEffect(() => validarSede(ids ? ids.split(',') : []), [ids])
  if (perfil.sedes.length < 2) return null
  return (
    <label className="selector-sede">
      <span className="solo-lectores">Sede</span>
      <select value={elegida} onChange={(e) => elegirSede(e.target.value)} aria-label="Sede">
        <option value="">{perfil.rolCodigo === 'admin_empresa' ? 'Todas las sedes' : 'Todas mis sedes'}</option>
        {perfil.sedes.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * Administrador y gestor (equipo SSO) de una empresa: trabajan con los formatos y los activos (tarea 3.4-B).
 * El usuario gestor entra a esas pantallas solo si el administrador le marcó alguna facultad que las usa (etapa 2); lo que de verdad puede lo decide la base de datos.
 */
function esEquipoSso(perfil: Perfil) {
  if (!perfil.empresaId) return false
  if (esAdminDeEmpresa(perfil) || perfil.rolCodigo === 'gestor') return true
  return perfil.rolCodigo === 'usuario_gestor' && ['inspecciones.registrar', 'inspecciones.ver', 'hallazgos.gestionar', 'passt.ver'].some((p) => puede(perfil, p))
}

/**
 * Formatos y activos de una empresa. Los botones se muestran según el rol (comodidad); quien decide de verdad
 * qué se puede hacer es la base de datos (permisos plantillas.editar, plantillas.publicar y activos.editar).
 */
function PantallasFormatos({ empresaId, partes, rutas, perfil }: { empresaId: string; partes: string[]; rutas: Rutas; perfil: Perfil }): ReactNode {
  const puedeEditar = perfil.esDueno || esAdminDeEmpresa(perfil) || perfil.rolCodigo === 'gestor'
  const puedePublicar = perfil.esDueno || perfil.rolCodigo === 'admin_empresa'
  if (partes[0] === 'activos') return <Activos key={empresaId} empresaId={empresaId} rutas={rutas} puedeEditar={puedeEditar} esDueno={perfil.esDueno} />
  if (partes[1])
    return <Editor key={partes[1]} plantillaId={partes[1]} rutas={rutas} puedeEditar={puedeEditar} puedePublicar={puedePublicar} solicita={perfil.rolCodigo === 'gestor' && !puedePublicar} />
  return <Formatos key={empresaId} empresaId={empresaId} rutas={rutas} puedeEditar={puedeEditar} />
}

function PantallaLlenar({ id, cuenta, empresaId, online }: { id: string; cuenta: string; empresaId: string; online: boolean }) {
  const uso = useUso(empresaId, online)
  return <Llenar id={id} cuenta={cuenta} sinEspacio={espacioLleno(uso)} />
}

/** Pantallas de gestión según la dirección (#/empresas, #/mi-empresa…). null = pantalla de inicio. */
function Gestion({ perfil, ruta, online }: { perfil: Perfil; ruta: string[]; online: boolean }): ReactNode {
  if (ruta[0] === 'empresas' && perfil.esDueno) {
    if (!ruta[1]) return <ListaEmpresas />
    if (ruta[1] === 'nueva')
      return (
        <FormFicha
          onCancelar={() => atras('/empresas')}
          onGuardar={async (ficha, sede) => {
            const id = await crearEmpresa(ficha, sede!)
            reemplazar(`/empresas/${id}`)
          }}
        />
      )
    const volver = () => atras(`/empresas/${ruta[1]}`)
    if (ruta[2] === 'usuarios') return <Usuarios key={ruta[1]} empresaId={ruta[1]} esDueno miId={perfil.id} sedesPropias={null} onVolver={volver} />
    if (ruta[2] === 'listas') return <Listas key={ruta[1]} empresaId={ruta[1]} onVolver={volver} />
    if (ruta[2] === 'carga') return <Carga key={ruta[1]} empresaId={ruta[1]} sedesPropias={null} onVolver={() => atras(`/empresas/${ruta[1]}/usuarios`)} />
    if (ruta[2] === 'formatos' || ruta[2] === 'activos') {
      const rutas: Rutas = { formatos: `/empresas/${ruta[1]}/formatos`, activos: `/empresas/${ruta[1]}/activos`, volver: `/empresas/${ruta[1]}` }
      return PantallasFormatos({ empresaId: ruta[1], partes: ruta.slice(2), rutas, perfil })
    }
    return <DetalleEmpresa key={ruta[1]} empresaId={ruta[1]} modo="dueno" />
  }
  if (ruta[0] === 'perfil') {
    if (ruta[1] === 'empresa' && perfil.empresaId) return <InfoEmpresa empresaId={perfil.empresaId} online={online} esAdmin={perfil.rolCodigo === 'admin_empresa'} esAdminSede={perfil.rolCodigo === 'admin_sede'} />
    return <MiInformacion perfil={perfil} online={online} />
  }
  if (ruta[0] === 'intentos' && perfil.esDueno) return <Intentos />
  // Ideas y comentarios: solo el dueño de la plataforma (17/11/2026).
  if (ruta[0] === 'ideas' && perfil.esDueno) return <Ideas online={online} />
  // Reclamos y consultas: cualquier persona con cuenta escribe al dueño; el dueño los ve todos y responde (21/12/2026).
  if (ruta[0] === 'reclamos') return <Reclamos perfil={perfil} online={online} />
  if (ruta[0] === 'inspecciones' && perfil.empresaId) {
    if (ruta[1] === 'llenar' && ruta[2] && esEquipoSso(perfil))
      return <PantallaLlenar key={ruta[2]} id={ruta[2]} cuenta={perfil.id} empresaId={perfil.empresaId} online={online} />
    if (ruta[1] === 'avance' && esEquipoSso(perfil)) return <Avance empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />
    if (ruta[1] === 'nueva' && ruta[2] && esEquipoSso(perfil))
      return <Inspecciones key={ruta.join('/')} empresaId={perfil.empresaId} cuenta={perfil.id} online={online} preset={{ plantilla: ruta[2], unidad: ruta[3] && ruta[3] !== '-' ? ruta[3] : null, activo: ruta[4] ?? null }} />
    if (ruta[1] === 'tipo' && ruta[2] === 'bombas' && esEquipoSso(perfil)) return <BombasIncendio key={ruta[3] ?? ''} abrir={ruta[3] === 'registro' ? 'registro' : undefined} empresaId={perfil.empresaId} cuenta={perfil.id} gestiona={esEquipoSso(perfil)} online={online} />
    if (ruta[1] === 'tipo' && ruta[2] && esEquipoSso(perfil))
      return <TipoInspeccion key={`${ruta[2]}${ruta[3] ?? ''}`} abrir={ruta[3] === 'registro' ? 'registro' : undefined} id={ruta[2]} empresaId={perfil.empresaId} cuenta={perfil.id} gestiona={esEquipoSso(perfil)} online={online} />
    // El detalle también lo abre cada firmante (la base de datos decide qué puede ver).
    if (ruta[1])
      return <DetalleInspeccion key={`${ruta[1]}${ruta[2] ?? ''}`} auto={ruta[2] === 'excel' || ruta[2] === 'pdf' || ruta[2] === 'vista' ? ruta[2] : undefined} id={ruta[1]} cuenta={perfil.id} empresaId={perfil.empresaId} online={online} esAdmin={esAdminDeEmpresa(perfil)}
        puedeAnular={esAdminDeEmpresa(perfil) || puede(perfil, 'inspecciones.anular')} puedeCorregir={esAdminDeEmpresa(perfil) || puede(perfil, 'inspecciones.editar_cerrada')} solicita={perfil.rolCodigo === 'gestor'} />
    if (esEquipoSso(perfil)) return <Inspecciones empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />
  }
  if (ruta[0] === 'firmas' && perfil.empresaId) return <MisFirmas cuenta={perfil.id} online={online} />
  if (ruta[0] === 'passt' && esEquipoSso(perfil) && perfil.empresaId) {
    if (ruta[1] === 'mis-actividades') return <MisActividades empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />
    if (ruta[1])
      return <ProgramaAnual key={ruta[1]} id={ruta[1]} empresaId={perfil.empresaId} online={online}
        permisos={{ editar: puede(perfil, 'passt.editar') || esAdminDeEmpresa(perfil) || perfil.rolCodigo === 'gestor', admin: esAdminDeEmpresa(perfil) || puede(perfil, 'passt.reprogramar'), general: perfil.rolCodigo === 'admin_empresa', cuenta: perfil.id, solicita: perfil.rolCodigo === 'gestor' && !puede(perfil, 'passt.reprogramar') }} />
    return <Programas empresaId={perfil.empresaId} online={online} sedesPropias={perfil.rolCodigo === 'admin_empresa' ? null : perfil.sedes} />
  }
  // Gestión de condiciones: administrador general, administrador de sede y gestor (la base de datos decide lo que cada uno hace).
  if (ruta[0] === 'condiciones' && perfil.empresaId && ['admin_empresa', 'admin_sede', 'gestor'].includes(perfil.rolCodigo ?? ''))
    return <Condiciones key="condiciones" cuenta={perfil.id} empresaId={perfil.empresaId} sedes={perfil.sedes} rolCodigo={perfil.rolCodigo ?? ''} online={online} />
  // Gestión de planes de acción: la misma pantalla con la matriz de planes (06/11/2026).
  if (ruta[0] === 'planes' && perfil.empresaId && ['admin_empresa', 'admin_sede', 'gestor'].includes(perfil.rolCodigo ?? ''))
    return <Condiciones key="planes" matriz="planes" cuenta={perfil.id} empresaId={perfil.empresaId} sedes={perfil.sedes} rolCodigo={perfil.rolCodigo ?? ''} online={online} />
  // Gestión de EPPs: control de entrega de equipos de protección personal (09/11/2026). La base de datos decide lo que cada uno hace.
  if (ruta[0] === 'epp' && perfil.empresaId && ['admin_empresa', 'admin_sede', 'gestor'].includes(perfil.rolCodigo ?? ''))
    return <GestionEpp key="epp" cuenta={perfil.id} empresaId={perfil.empresaId} nombre={perfil.apellidosNombres} cargo={perfil.puesto} esAdmin={esAdminDeEmpresa(perfil)} online={online} />
  // Capacitaciones (30/11/2026): la ven todos los de la empresa; cada pantalla decide qué muestra según el rol (la base de datos lo exige igual).
  if (ruta[0] === 'capacitaciones' && perfil.empresaId) return <Capacitaciones perfil={perfil} ruta={ruta} online={online} />
  if (ruta[0] === 'hallazgos' && perfil.empresaId)
    return <Hallazgos key={ruta[1] ?? 'todos'} empresaId={perfil.empresaId} cuenta={perfil.id} gestiona={esEquipoSso(perfil)} online={online} inspeccionId={ruta[1]} />
  if ((ruta[0] === 'formatos' || ruta[0] === 'activos') && esEquipoSso(perfil) && perfil.empresaId) {
    const rutas: Rutas = { formatos: '/formatos', activos: '/activos', volver: null }
    return PantallasFormatos({ empresaId: perfil.empresaId, partes: ruta, rutas, perfil })
  }
  // Conoce al equipo de SST (etapa 4): todas las cuentas de una empresa; el gestor además escribe su propio WhatsApp.
  // Documentos (03/12/2026): administradores y gestores, todo; los demás, lo público y lo compartido con sus grupos (solo ver).
  // Estadísticas (03/12/2026): administradores y gestores; la base de datos decide qué sedes ve, llena y configura cada uno.
  if (ruta[0] === 'estadisticas' && perfil.empresaId && ['admin_empresa', 'admin_sede', 'gestor'].includes(perfil.rolCodigo ?? '')) return <Estadisticas perfil={perfil} online={online} />
  // Comité de SST → Elecciones (17/12/2026): administradores y gestores con el permiso «Comité de SST».
  if (ruta[0] === 'comite' && perfil.empresaId && puede(perfil, 'csst.gestionar')) return <ComiteSst perfil={perfil} ruta={ruta} online={online} />
  if (ruta[0] === 'documentos' && perfil.empresaId) return veDocumentos(perfil) ? <Documentos perfil={perfil} online={online} /> : <DocumentosCompartidos online={online} />
  // Mis actividades del programa anual para quien las tiene a cargo (como persona o por su rol), aunque no vea el programa (02/12/2026).
  if (ruta[0] === 'mis-actividades' && perfil.empresaId) return <MisActividades empresaId={perfil.empresaId} cuenta={perfil.id} online={online} />
  if (ruta[0] === 'equipo' && perfil.empresaId) return <EquipoSst online={online} puedeEditar={['admin_empresa', 'admin_sede', 'gestor'].includes(perfil.rolCodigo ?? '')} esGeneral={perfil.rolCodigo === 'admin_empresa'} esGestor={perfil.rolCodigo === 'gestor'} sedes={perfil.sedes} />
  // Solicitudes de cambio del gestor y su respuesta (etapa 2).
  if (ruta[0] === 'solicitudes' && perfil.empresaId && (esAdminDeEmpresa(perfil) || perfil.rolCodigo === 'gestor'))
    return <Solicitudes cuenta={perfil.id} resuelve={puede(perfil, 'solicitudes.resolver')} online={online} />
  // El gestor maneja el personal de sus sedes (usuarios y usuarios gestores): solo las pantallas de Usuarios y de la carga por Excel.
  if (ruta[0] === 'mi-empresa' && perfil.rolCodigo === 'gestor' && perfil.empresaId && (ruta[1] === 'usuarios' || ruta[1] === 'carga')) {
    if (ruta[1] === 'carga') return <Carga empresaId={perfil.empresaId} sedesPropias={perfil.sedes} onVolver={() => atras('/mi-empresa/usuarios')} />
    return <Usuarios empresaId={perfil.empresaId} esDueno={false} miId={perfil.id} sedesPropias={perfil.sedes} rolMio="gestor" onVolver={() => atras('/perfil')} />
  }
  if (ruta[0] === 'mi-empresa' && esAdminDeEmpresa(perfil) && perfil.empresaId) {
    // «Mi empresa» vive ahora en Perfil → Información de la empresa (revisión de diseño, obs. 11).
    // El administrador de sede maneja las personas de sus sedes; las listas, los contactos y los logos son del administrador general.
    const general = perfil.rolCodigo === 'admin_empresa'
    const volver = () => atras('/perfil/empresa')
    if (ruta[1] === 'usuarios') return <Usuarios empresaId={perfil.empresaId} esDueno={false} miId={perfil.id} sedesPropias={general ? null : perfil.sedes} rolMio={perfil.rolCodigo ?? 'admin_empresa'} puedeFacultades={puede(perfil, 'facultades.dar')} onVolver={volver} />
    if (ruta[1] === 'listas' && general) return <Listas empresaId={perfil.empresaId} onVolver={volver} />
    if (ruta[1] === 'carga') return <Carga empresaId={perfil.empresaId} sedesPropias={general ? null : perfil.sedes} onVolver={() => atras('/mi-empresa/usuarios')} />
    return <InfoEmpresa empresaId={perfil.empresaId} online={online} esAdmin={general} esAdminSede={!general} />
  }
  return null
}

export default function App() {
  const online = useOnline()
  const ruta = useRuta()
  const { sesion, recargar } = useSesion(online)
  // La contraseña recién escrita se guarda solo en memoria, para no volver a pedirla en el cambio obligatorio.
  const [claveIngreso, setClaveIngreso] = useState<string | null>(null)
  // Inspecciones sin señal (3.4-C): se pide que el navegador no borre la memoria de la app, y con sesión y señal
  // se envía la cola y se actualiza la copia local de formatos y activos.
  const perfil = sesion.fase === 'dentro' ? sesion.perfil : null
  useEffect(() => void pedirPersistencia(), [])
  // Al mirar como otra persona («ver como») no se envía ni se guarda nada de su cola de trabajo sin señal.
  useSincronizacion(perfil && !perfil.soloLectura ? perfil.id : null, perfil?.empresaId ?? null, online, perfil ? esEquipoSso(perfil) : false)
  // Campana: planes de acción a mi cargo, firmas y solicitudes, en una sola llamada cada 2 minutos.
  const avisos = useAvisos(perfil?.empresaId ? perfil.id : null, online)
  // Al cambiar la sede activa, las pantallas se arman de nuevo con los datos de esa sede.
  const sedeElegida = useSedeActiva()

  // Textos legales (#/legal/…): se pueden leer en cualquier momento, también antes de ingresar.
  const legal = ruta[0] === 'legal' && esDocumentoLegal(ruta[1]) ? ruta[1] : null
  // Documentos públicos del QR general (#/qr/<código>, 01/12/2026): se abren sin cuenta, también con la sesión abierta.
  const qr = ruta[0] === 'qr' && /^[0-9a-f]{64}$/.test(ruta[1] ?? '') ? ruta[1] : null
  // Voto por enlace de la elección del Comité de SST (#/votar/<código>, 17/12/2026): sin cuenta, con el número de documento.
  const voto = ruta[0] === 'votar' && /^[0-9a-f]{64}$/.test(ruta[1] ?? '') ? ruta[1] : null
  // Al mirar como otra persona no se piden sus pasos pendientes (cambiar contraseña, aceptar términos): no son de quien mira.
  const verComo = sesion.fase === 'dentro' && sesion.perfil.soloLectura
  const dentroDeLaApp = sesion.fase === 'dentro' && (verComo || (!sesion.perfil.debeCambiarContrasena && sesion.perfil.terminosAceptados))

  let contenido: ReactNode
  let ancho = false
  if (qr) {
    contenido = <DocumentosPublicos token={qr} />
    ancho = true
  } else if (voto) {
    contenido = <VotoEnlace token={voto} />
    ancho = true
  } else if (legal && !dentroDeLaApp) {
    contenido = <PaginaLegal documento={legal} />
    ancho = true
  } else if (sesion.fase === 'cargando') {
    contenido = <Esqueleto forma="formulario" />
  } else if (sesion.fase === 'fuera') {
    contenido = <Ingreso aviso={sesion.aviso} onIngreso={setClaveIngreso} />
  } else if (sesion.perfil.debeCambiarContrasena && !verComo) {
    contenido = (
      <CambioContrasena
        perfil={sesion.perfil}
        claveActual={claveIngreso}
        onListo={() => {
          setClaveIngreso(null)
          recargar()
        }}
      />
    )
  } else if (!sesion.perfil.terminosAceptados && !verComo) {
    // Una vez tras ingresar (y de nuevo solo si cambian los textos): aceptar términos y política de privacidad.
    contenido = <Aceptacion perfil={sesion.perfil} onListo={recargar} />
    ancho = true
  } else {
    // Ya con sesión: barra con el logo pequeño (decisión del dueño, tarea 2.1a), también en el inicio.
    const gestion = legal ? <PaginaLegal documento={legal} /> : Gestion({ perfil: sesion.perfil, ruta, online })
    return (
      <main className="screen gestion">
        <button className="saltar" type="button" onClick={() => document.getElementById('contenido')?.focus()}>Saltar al contenido</button>
        {verComo && <AvisoVerComo perfil={sesion.perfil} />}
        <Barra perfil={sesion.perfil} avisos={avisos} online={online} />
        {gestion ? (
          <section key={sedeElegida} id="contenido" tabIndex={-1} className="panel panel-ancho">{gestion}</section>
        ) : (
          <section key={sedeElegida} id="contenido" tabIndex={-1} className="panel panel-inicio">
            <Inicio perfil={sesion.perfil} online={online} />
          </section>
        )}
        {!legal && <PieLegal />}
        <AvisoCookies />
        <SalidaArchivo />
      </main>
    )
  }

  // Antes de entrar (y en el cambio obligatorio de contraseña): franja con el logo animado.
  return (
    <main className="screen" data-fase={sesion.fase}>
      <header className="sign">
        <Logo animado fondo="oscuro" className="logo-ingreso" />
        <h1 className="brand">
          <span className="brand-1">Centinel</span> <span className="brand-2">
            Risk <span>Control</span>
          </span>
        </h1>
      </header>

      <section className={ancho ? 'panel panel-legal' : 'panel'}>
        {contenido}
        {!legal && <PieLegal />}
        <footer className="foot">{VERSION}</footer>
      </section>
      <AvisoCookies />
    </main>
  )
}

const VERSION = 'Versión 0.9.7'
