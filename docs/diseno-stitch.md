# GusgearApp: instrucciones de diseño para Stitch

Cómo usar este archivo: pega primero la sección **1. Contexto y estilo**. Después pide las pantallas
una por una, pegando el bloque de cada una. Stitch da mejores resultados con una pantalla a la vez.

---

## 1. Contexto y estilo (pegar primero)

Diseña una web app llamada **Gusgear**. Sirve para que negocios pequeños de comida en México
(taquerías, cafeterías, puestos) manejen su equipo, su menú, sus pedidos y sus ventas. Todo el
texto de la interfaz va en **español de México**, con frases cortas y sencillas. Los usuarios no son
técnicos.

- **Primero el celular:** dueños y cajeros la usan sobre todo desde el teléfono, de pie y con prisa.
  Diseña cada pantalla a 390 px de ancho y luego cómo se adapta a escritorio (contenido centrado,
  máximo unos 768 px de ancho).
- **Botones y campos grandes:** mínimo 44 px de alto, fáciles de tocar con el pulgar.
- **Estilo:** limpio, cálido y confiable. Tarjetas blancas con bordes suaves y esquinas redondeadas.
- **Logo:** un cuadro verde bosque con esquinas redondeadas y una "g" blanca con una hojita verde
  claro, junto a la palabra "Gusgear" en café muy oscuro. Adjuntar la imagen del logo.
- **Colores, tomados del logo (aproximados):** verde bosque #1E4A28 como color principal de botones y
  acciones; verde hoja #4CAF50 como acento (estados activos, éxito); café oscuro #2A1610 para títulos
  y texto; fondo crema #FBF7EF.
- **Tipografía:** sans serif geométrica y redondeada, parecida a la del logo (por ejemplo Poppins u
  Outfit), muy legible, con jerarquía clara entre títulos, texto y notas.
- **Estados:** diseña también cómo se ve cargando, un error (mensaje rojo claro, sin palabras
  técnicas) y una lista vacía (con un texto amable que diga qué hacer).
- **Accesible:** buen contraste y nunca uses solo el color para dar información.

### Las tres personas que usan la app

| Persona | Qué hace |
| --- | --- |
| Administrador | Dueño de la plataforma. Da de alta negocios, los suspende e invita a sus dueños. |
| Dueño | Maneja un negocio: cambia sus datos e invita o quita cajeros y otros dueños. |
| Cajero | Trabaja en un negocio. Más adelante capturará pedidos. |

Una misma persona puede pertenecer a varios negocios. Nadie se registra solo: todos entran con un
**enlace de invitación**, que sirve una sola vez y vence a los 7 días. La app no manda correos: el
enlace se **copia** y se comparte por WhatsApp.

### Barra superior (en todas las pantallas después de iniciar sesión)

- A la izquierda, el nombre del negocio abierto. Si la persona tiene varios lugares (varios negocios
  y/o "Administración"), es un selector para cambiar entre ellos.
- A la derecha, el nombre de la persona (se oculta en celular) y el botón **Salir**.

---

## 2. Pantallas que ya existen (fase 1)

### 2.1 Iniciar sesión

Pantalla centrada con el logo de Gusgear. Campos: **Correo** y **Contraseña**. Botón
**Entrar**. Error posible: "Correo o contraseña incorrectos". Si alguien se equivoca muchas veces,
aparece un aviso para que espere unos minutos. No hay "Crear cuenta" ni "Olvidé mi contraseña".

### 2.2 Aceptar invitación

Se abre desde el enlace que le mandaron a la persona. Muestra: "Te invitaron a **[Negocio]** como
**Dueño / Cajero**" y el correo invitado (no se puede cambiar).

- Si la persona todavía no tiene cuenta: campos **Tu nombre** y **Contraseña** (nota: "Mínimo 10
  caracteres"), botón **Crear cuenta y entrar**.
- Si ya tiene cuenta: solo **Contraseña**, botón **Entrar y aceptar**.
- Estado de enlace inválido o vencido: mensaje claro que diga "Pide un enlace nuevo a quien te
  invitó".

### 2.3 Administración (solo administrador)

- Formulario **Agregar negocio**: **Nombre del negocio** y **Correo del dueño**. Al crearlo,
  aparece el enlace de invitación con un botón **Copiar enlace** y un aviso: "Este enlace solo se
  muestra una vez".
- Lista de negocios, en tarjetas. Cada una muestra: nombre, fecha en que se creó, estado
  (**Activo** o **Suspendido**), dueños (nombre y correo) e invitaciones de dueño pendientes con su
  fecha de vencimiento.
- Acciones de cada negocio: **Suspender** / **Reactivar** (pedir confirmación antes de suspender) e
  **Invitar otro dueño** (pide un correo y da un enlace para copiar).

### 2.4 Negocio: pestañas para el dueño

Debajo de la barra superior hay dos pestañas: **Equipo** y **Ajustes**. Dibújalas para que después
quepan más (Menú, Pedidos, Ventas).

#### Equipo

- **Invitar a alguien:** campo **Correo**, selector de rol (**Cajero** o **Dueño**) y botón
  **Crear enlace**. El resultado es el enlace con **Copiar enlace**, igual que en Administración.
- **Personas del equipo:** lista con nombre, correo y rol. El dueño puede cambiar el rol o
  **Quitar** a alguien (con confirmación). La persona que está usando la app aparece marcada como
  "Tú".
- **Invitaciones pendientes:** correo, rol, "Vence el [fecha]" y botón **Cancelar invitación**.

#### Ajustes

Formulario con **Nombre del negocio**, **Moneda** (Peso mexicano MXN o Dólar USD) y **Zona
horaria** (por ejemplo, Ciudad de México). Botón **Guardar cambios** y un aviso breve de "Cambios
guardados".

### 2.5 Negocio: vista del cajero

Por ahora es una bienvenida sencilla: "Ya eres parte del equipo. Aquí vas a capturar los pedidos
cuando esa sección esté lista." Diséñala para que después se convierta en la pantalla de pedidos.

### 2.6 Mensajes sin negocio

Pantalla simple con un solo mensaje, para dos casos:

- "Tu cuenta no pertenece a ningún negocio. Pide una invitación al dueño."
- "Tu negocio está suspendido. Habla con quien administra GusgearApp."

---

## 3. Pantallas futuras (opcional, para que el estilo ya las contemple)

Todavía no están programadas y los detalles pueden cambiar. Úsalas para que el sistema visual
funcione también con ellas.

- **Menú (dueño):** categorías (Tacos, Bebidas…) y productos con nombre, precio, foto opcional y un
  interruptor de "Disponible".
- **Menú público con QR:** lo que ve el cliente en su celular al escanear el código QR del negocio.
  Sin iniciar sesión. Muestra el nombre del negocio y su menú por categorías, con precios.
- **Capturar pedido (cajero):** botones grandes por producto para tocar rápido, cantidades, total en
  pesos y botón **Cobrar**.
- **Ventas (dueño):** total vendido hoy, número de pedidos, productos más vendidos y una gráfica por
  día de la semana.

---

## 4. Lo que necesito de vuelta

Para pasárselo a quien va a programar la app:

1. Las pantallas exportadas como imágenes o HTML.
2. La paleta de colores con sus códigos (por ejemplo, #047857).
3. La tipografía y los tamaños de títulos y texto.

---

## 5. Panel del administrador

Dos pantallas, una por prompt. Los productos y los reportes todavía no existen en la app: hay que
programarlos después del diseño.

### 5.1 Resumen

```
Diseña la pantalla "Resumen" del panel del administrador de Gusgear. Usa exactamente el mismo estilo que la pantalla de inicio de sesión: fondo crema #FBF7EF, tarjetas blancas con esquinas redondeadas y bordes suaves, verde bosque #1E4A28 para acciones, verde hoja #4CAF50 como acento, texto café oscuro #2A1610 y tipografía Poppins. Todo en español de México.

Quién la usa: el administrador de la plataforma. Sus clientes son los negocios de comida (taquerías, cafeterías) que usan Gusgear. Aquí ve de un vistazo cómo van todos sus clientes. La usa más en computadora, pero también debe verse bien en celular.

Navegación del administrador:
- En escritorio, una barra lateral izquierda con el logo de Gusgear arriba y tres secciones: "Resumen" (activa), "Negocios" y "Reportes". "Reportes" lleva un globito con el número de reportes abiertos. Abajo, el nombre del administrador y el botón "Salir".
- En celular, la barra lateral se vuelve una barra inferior con las mismas tres secciones e íconos.

Contenido:
1. Saludo: "Hola, [nombre]" y la fecha de hoy.
2. Fila de tarjetas con números grandes:
   - "Negocios activos": 24, con una nota pequeña "+3 este mes".
   - "Suspendidos": 2.
   - "Invitaciones sin aceptar": 5, con la nota "2 vencen esta semana".
   - "Productos en menús": 1,280, la suma de los productos de todos los negocios.
   - "Reportes abiertos": 4, destacada con color si hay alguno urgente.
3. Sección "Reportes abiertos": lista de los 5 más recientes. Cada fila muestra el título del reporte, el negocio que lo mandó, hace cuánto llegó ("hace 2 horas") y una etiqueta de estado: "Nuevo" o "En revisión". Si es urgente, una etiqueta roja "Urgente". Botón "Ver todos" que lleva a Reportes.
4. Sección "Negocios recientes": los últimos 5 negocios dados de alta, con nombre, dueño, fecha de alta, estado ("Activo" o "Suspendido") y cuántos productos tiene en su menú. Botón "Ver todos" y botón principal "Agregar negocio".

Usa datos de ejemplo realistas de México: "Taquería Las Flores", "Café La Esquina", "Tortas El Güero", "Antojitos Doña Mary".

Diseña también:
- Celular, a 390 px: las tarjetas en dos columnas y las listas una debajo de otra.
- Estado vacío: todavía no hay negocios. Mensaje amable "Aún no tienes negocios. Agrega el primero para empezar." con el botón "Agregar negocio".
- Sin reportes abiertos: un mensaje tranquilo "Todo en orden: no hay reportes abiertos."
```

### 5.2 Reportes

```
Diseña la pantalla "Reportes" del panel del administrador de Gusgear, con el mismo estilo y la misma navegación que la pantalla "Resumen" (ahora con "Reportes" activa).

Qué es un reporte: el dueño o un cajero de un negocio avisa que algo falla o que necesita ayuda, por ejemplo "No puedo invitar a mi cajero" o "El menú no muestra las fotos". El administrador los atiende aquí.

Pantalla 1, lista de reportes:
- Pestañas o filtros: "Abiertos" (por defecto), "Resueltos" y "Todos".
- Buscador por negocio o por título.
- Cada reporte en una fila o tarjeta: título, negocio, quién lo mandó (nombre y rol: Dueño o Cajero), fecha, categoría ("Algo no funciona", "Duda", "Sugerencia") y estado ("Nuevo", "En revisión", "Resuelto"). Los urgentes llevan una etiqueta roja "Urgente".

Pantalla 2, detalle de un reporte (al tocar uno):
- Título, negocio, quién lo mandó y cuándo, categoría y estado.
- La descripción que escribió la persona y, si la hay, una captura de pantalla adjunta.
- Datos de contacto de quien lo mandó (correo), con un botón para copiarlo.
- Historial: una línea de tiempo con los cambios de estado y notas internas del administrador.
- Campo "Agregar nota" y botones para cambiar el estado: "Marcar en revisión" y "Marcar como resuelto" (el principal en verde bosque).
- En escritorio, el detalle puede abrirse como panel a la derecha de la lista. En celular, como pantalla completa con flecha para regresar.

Diseña también el estado vacío de la lista: "No hay reportes abiertos. Todo en orden."
```

---

## 6. Panel del dueño del negocio

Seis prompts, uno por pantalla. Pega primero el 6.0, que trae el estilo y la navegación.
Casi todo esto todavía no existe en la app: se programa después del diseño.

### 6.0 Contexto, estilo y navegación (pegar primero)

```
Ahora diseña el panel del DUEÑO de un negocio en Gusgear, con exactamente el mismo estilo que el panel del administrador: fondo crema #FBF7EF, tarjetas blancas con esquinas redondeadas (20 px) y bordes suaves #E0D6C8, verde bosque #1E4A28 para acciones, verde hoja #4CAF50 como acento, texto café oscuro #2A1610, títulos en Outfit y texto en Poppins. Todo en español de México. Precios en pesos mexicanos con este formato: $1,250.00.

Quién lo usa: el dueño de un negocio de comida pequeño (taquería, cafetería, puesto). Lo usa en el celular y en una tableta o computadora en el mostrador. Debe ser muy rápido y fácil, con botones grandes.

Navegación (igual que la del administrador):
- En escritorio, una barra lateral izquierda. Arriba, el logo de Gusgear y debajo el nombre del negocio ("Taquería Las Flores"); si la persona tiene varios negocios, el nombre es un selector para cambiar de negocio. Cuatro secciones con ícono: "Resumen", "Caja", "Menú" y "Ajustes". Junto a "Caja" va una etiqueta pequeña: un punto verde con "Abierta" o gris con "Cerrada". Abajo, el nombre de la persona, su rol ("Dueño") y el botón "Salir".
- En celular, una barra arriba con el logo, el nombre del negocio y "Salir", y una barra inferior con las cuatro secciones.
- Los cajeros solo ven la sección "Caja".

Datos de ejemplo: negocio "Taquería Las Flores", dueña "Guadalupe Ramírez", cajero "Luis Pérez". Productos: Taco al pastor $25.00, Taco de suadero $25.00, Gringa $65.00, Quesadilla $45.00, Agua de horchata $30.00, Refresco $28.00, Flan $35.00.
```

### 6.1 Resumen

```
Diseña la pantalla "Resumen" del panel del dueño, con "Resumen" activa en la navegación.

Contenido:
1. Saludo "Hola, Guadalupe" con la fecha de hoy. A la derecha, un aviso del estado de la caja: si está cerrada, un botón principal "Abrir caja"; si está abierta, "Caja abierta desde las 9:00 a. m." con el botón "Ir a la caja".
2. Tarjetas con números grandes:
   - "Vendido hoy": $3,480.00, con "+12% que el martes pasado" en verde (o en rojo si es menos).
   - "Vendido este mes": $64,250.00.
   - "Pedidos hoy": 52.
   - "Ticket promedio": $66.90 (lo que gasta en promedio cada cliente).
   - "Productos en el menú": 34, con "3 no disponibles".
3. Gráfica "Ventas de este mes": barras por día del mes en verde bosque, con el día de hoy resaltado en verde hoja. Al pasar el dedo o el mouse sobre una barra, muestra la fecha y el total. Encima, un selector: "Este mes" / "Mes pasado".
4. "Lo más vendido": los 5 productos más vendidos del mes, con cuántos se vendieron y una barra horizontal que muestra la proporción.
5. "Cómo te pagan": cuánto entró este mes en efectivo, tarjeta y transferencia, con su porcentaje.
6. "Horas con más ventas": una gráfica pequeña de barras por hora del día (8 a. m. a 11 p. m.).
7. "Últimos cortes de caja": los 3 cierres de caja más recientes con fecha, total vendido y si cuadró el efectivo ("Cuadró" en verde o "Faltaron $50.00" en rojo). Botón "Ver todos".

Diseña también:
- Celular, a 390 px: tarjetas en dos columnas y las gráficas a lo ancho.
- Estado vacío (negocio nuevo, sin ventas): mensaje amable "Aún no tienes ventas. Agrega tu menú y abre la caja para empezar." con dos botones: "Agregar mi menú" y "Abrir caja".
```

### 6.2 Caja: abrir y tomar pedidos

```
Diseña la sección "Caja" del panel del dueño, con "Caja" activa en la navegación. Aquí el dueño o el cajero abren la caja al empezar el día, toman los pedidos, cobran y marcan cuando se entregan. Se usa de pie y con prisa, en celular o tableta: los botones deben ser muy grandes y fáciles de tocar.

Pantalla 1, caja cerrada:
- Mensaje "La caja está cerrada" y un formulario sencillo: "¿Con cuánto efectivo empiezas?" (fondo de caja, por ejemplo $500.00) y botón principal grande "Abrir caja".

Pantalla 2, caja abierta, lista de pedidos:
- Arriba, una barra con: "Caja abierta desde las 9:00 a. m.", quién la abrió, el total vendido hasta ahora ($3,480.00) y el botón "Cerrar caja".
- Botón principal muy visible "Nuevo pedido".
- Pestañas para filtrar: "En preparación" (con número), "Listos", "Entregados" y "Todos".
- Cada pedido en una tarjeta: número (#24), mesa o nombre del cliente ("Mesa 3", "Para llevar: Juan"), hora, resumen de productos ("3 tacos al pastor, 1 horchata"), total, estado del pago ("Pagado: efectivo" o "Por cobrar" en ámbar) y un botón grande para pasarlo al siguiente estado: "Marcar listo" o "Marcar entregado".

Pantalla 3, nuevo pedido:
- Izquierda (o arriba en celular): los productos del menú como botones grandes en cuadrícula, con nombre, precio y foto si tiene, agrupados por categorías en pestañas ("Tacos", "Especialidades", "Bebidas", "Postres"). Un buscador. Los productos no disponibles se ven apagados.
- Derecha (o una barra fija abajo en celular que se abre al tocarla): el pedido actual, con cada producto, botones de − y + para la cantidad, una nota opcional por producto ("sin cebolla"), campo "Mesa o nombre", opción "Comer aquí" / "Para llevar" y el total grande.
- Botones "Cobrar ahora" (principal) y "Cobrar después".

Pantalla 4, cobrar (una ventana encima):
- Total a cobrar en grande.
- Forma de pago en botones grandes: "Efectivo", "Tarjeta", "Transferencia".
- Si es efectivo: campo "¿Con cuánto paga?", botones rápidos ($100, $200, $500) y el cambio calculado en grande ("Cambio: $35.00").
- Botón "Confirmar pago".
```

### 6.3 Caja: cerrar caja e historial

```
Diseña dos pantallas más de la sección "Caja", con el mismo estilo.

Pantalla 1, cerrar caja (corte del día):
- Resumen del día: hora de apertura y de cierre, quién abrió y quién cierra, número de pedidos y total vendido en grande.
- Cuánto entró por cada forma de pago: efectivo, tarjeta y transferencia.
- Productos vendidos en el día: lista con cantidad y total por producto.
- Cuadre de efectivo: "Fondo inicial $500.00 + ventas en efectivo $1,980.00 = deberías tener $2,480.00". Campo "¿Cuánto efectivo hay en la caja?" y el resultado: "Cuadra" en verde, o "Faltan $50.00" / "Sobran $20.00" en rojo o ámbar.
- Nota opcional para el corte.
- Aviso si quedan pedidos sin cobrar o sin entregar, con un enlace para verlos.
- Botón principal "Cerrar caja".

Pantalla 2, historial de cortes:
- Lista de cierres de caja anteriores: fecha, horario, total vendido, número de pedidos y si cuadró el efectivo.
- Filtro por mes.
- Al tocar uno, se ve su resumen completo como en la pantalla de cerrar caja, pero ya sin poder editarlo, con el botón "Descargar" (PDF).
```

### 6.4 Menú

```
Diseña la sección "Menú" del panel del dueño, con "Menú" activa en la navegación. Es el catálogo de productos del negocio: de aquí salen los productos que se venden en la caja.

Contenido:
- Arriba: título "Menú", número de productos ("34 productos") y tres botones: "Agregar producto" (principal), "Subir menú con foto o PDF" (con un ícono de destellos que indique que lo hace la IA) y "Compartir menú" (muestra un código QR para que los clientes vean el menú en su celular).
- Buscador.
- Categorías en pestañas o en una lista lateral: "Todos", "Tacos", "Especialidades", "Bebidas", "Postres", con el número de productos de cada una, y un botón "+ Categoría". Las categorías se pueden renombrar, ordenar arrastrándolas y borrar.
- Productos en tarjetas o filas, agrupados por categoría: foto (o un espacio con el ícono de un plato si no tiene), nombre, descripción corta, precio y un interruptor "Disponible". Botón para editar en cada uno.

Ventana para agregar o editar un producto:
- Foto (tomarla o subirla), nombre, descripción, precio, categoría (selector, con opción de crear una nueva) e interruptor "Disponible".
- Botones "Guardar" y "Cancelar"; al editar, también "Borrar producto" en rojo, con confirmación.

Diseña también:
- Celular, a 390 px: categorías en pestañas que se deslizan de lado y productos en lista.
- Estado vacío: "Tu menú está vacío. Agrega tus productos uno por uno, o toma una foto de tu menú y lo llenamos por ti." con los botones "Subir menú con foto o PDF" (destacado) y "Agregar producto".
```

### 6.5 Menú: subir con foto o PDF

```
Diseña el proceso "Subir menú con foto o PDF", dentro de la sección "Menú". El dueño toma una foto de su menú impreso o sube un PDF, y la IA lee los productos, precios y categorías para que no tenga que escribirlos.

Paso 1, subir:
- Zona grande para soltar archivos o tocar, con dos botones: "Tomar foto" y "Subir archivo". Se aceptan fotos y PDF; se pueden subir varias fotos si el menú tiene varias páginas.
- Consejos cortos: "Que se lean bien los precios", "Con buena luz", "Una página por foto".

Paso 2, leyendo:
- Miniaturas de lo que se subió y un indicador de progreso con el texto "Estamos leyendo tu menú…". Dura unos segundos.

Paso 3, revisar:
- "Encontramos 28 productos en 4 categorías. Revisa que todo esté bien antes de guardar."
- Lista agrupada por categoría. Cada producto con una casilla para incluirlo, y su nombre, precio y descripción editables ahí mismo.
- Los productos con dudas (por ejemplo, un precio que no se leyó bien) se marcan en ámbar con "Revisa este precio".
- Si ya existe un producto con el mismo nombre, aviso: "Ya existe; se actualizará el precio de $25.00 a $28.00".
- Botones "Guardar 28 productos" (principal) y "Cancelar".

Diseña también el error: "No pudimos leer tu menú. Intenta con una foto más clara o con mejor luz." con el botón "Intentar otra vez".
```

### 6.6 Ajustes

```
Diseña la sección "Ajustes" del panel del dueño, con "Ajustes" activa en la navegación. En escritorio, una lista de apartados a la izquierda y el contenido a la derecha; en celular, la lista y al tocar un apartado se abre en pantalla completa con flecha para regresar.

Apartados:
1. "Mi negocio": nombre del negocio, logo (subir imagen), moneda ("Peso mexicano (MXN)" o "Dólar (USD)") y zona horaria ("Ciudad de México"). Botón "Guardar cambios" y el aviso "Cambios guardados".
2. "Equipo": personas del negocio con nombre, correo y rol (Dueño o Cajero); quien usa la app se marca con "Tú". Se puede cambiar el rol o quitar a alguien, con confirmación. Botón "Invitar a alguien": pide correo y rol y da un enlace con el botón "Copiar enlace" y el aviso "Este enlace solo se muestra una vez y vence en 7 días". Abajo, las invitaciones pendientes con "Vence el [fecha]" y el botón "Cancelar invitación".
3. "Caja y pagos": formas de pago que acepta el negocio (interruptores para efectivo, tarjeta y transferencia) y el fondo de caja que se sugiere al abrir.
4. "Reportar un problema": formulario con categoría ("Algo no funciona", "Duda", "Sugerencia"), título, descripción, casilla "Es urgente: no puedo vender", y la opción de adjuntar una captura de pantalla. Botón "Enviar reporte" y la confirmación "Recibimos tu reporte. Te avisaremos cuando lo revisemos." Debajo, "Mis reportes": los que ya mandó, con título, fecha y estado ("Nuevo", "En revisión", "Resuelto").
5. "Mi cuenta": nombre, correo y botón "Cambiar contraseña".
```
