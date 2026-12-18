# SmartRent

Controle desde Gladys los dispositivos SmartRent de su apartamento: cerraduras, termostatos, interruptores, reguladores, sensores de fugas de agua y de movimiento. SmartRent equipa apartamentos de alquiler en Estados Unidos y Canadá; la integración usa la misma cuenta que la aplicación de residentes SmartRent.

## Funcionamiento

Los hubs SmartRent no tienen acceso local: la integración pasa por la nube SmartRent, como la aplicación de residentes. Los cambios (puerta abierta, nueva temperatura, fuga) llegan en tiempo real; una actualización completa, con el intervalo que elija, aporta además el estado de conexión y el nivel de las baterías.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **SmartRent** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Correo electrónico** y **Contraseña**: los de su cuenta de residente SmartRent.
- **Código de dos factores**: déjelo vacío, salvo si su cuenta usa la autenticación de dos factores. En ese caso, guarde una vez: SmartRent le envía un código (SMS o correo) y el estado se lo pide. Introduzca el código en este campo y guarde de nuevo. La sesión se conserva después: no hace falta un código nuevo cuando la integración se reinicia.
- **Intervalo de actualización (s)**: cada cuánto se vuelve a leer todo desde SmartRent (300 s por defecto, 60 s como mínimo).

Guarde: el estado indica **Conectado**. El botón **Probar la conexión** se vuelve a conectar e indica cuántos dispositivos se encontraron; con la autenticación de dos factores, también pide un código nuevo a SmartRent cuando el anterior caducó.

## Dispositivos

Abra la pestaña **Descubrimiento** y añada los dispositivos que quiera:

| Dispositivo SmartRent | En Gladys                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------- |
| Cerradura             | Cerradura (cerrar/abrir), último evento («Unlocked by keypad»...), batería               |
| Termostato            | Temperatura, humedad, consignas de calefacción y refrigeración, modo, ventilador, estado |
| Interruptor           | Encendido/apagado                                                                        |
| Regulador             | Nivel (0-100 %)                                                                          |
| Sensor de fugas       | Fuga de agua, batería                                                                    |
| Sensor de movimiento  | Movimiento, batería                                                                      |

Las temperaturas están en grados **Fahrenheit**, la unidad de SmartRent. Un dispositivo sin conexión muestra la insignia **inaccesible**.

## Escenas y paneles

**Disparadores de escena**:

- **Puerta cerrada o abierta**: filtro por cerradura y nuevo estado; variables: estado, nombre de la cerradura, evento de la cerradura (quién o qué la abrió).
- **Fuga de agua detectada**: filtro por sensor; variable: nombre del sensor.
- **Dispositivo desconectado o de nuevo en línea**: filtro por dispositivo y estado; variables: estado, nombre del dispositivo.
- **Batería baja**: la batería de un dispositivo baja del 20 %; variables: nivel de batería, nombre del dispositivo.

**Acciones de escena**:

- **Cerrar o abrir una puerta**: salida «cierre solicitado».
- **Cerrar todas las puertas**: cierra cada puerta que aún no lo esté; salida: número de puertas en proceso de cierre.
- **Ajustar un termostato**: modo, ventilador, consignas de calefacción y refrigeración (°F); los campos vacíos no cambian.
- **Actualizar dispositivos SmartRent**: salidas número de dispositivos y de dispositivos sin conexión.

**Widget de panel** — **Apartamento SmartRent**: puertas cerradas, temperatura en directo de los termostatos, estado de cada cerradura y sensor de fugas, dispositivos sin conexión, con los botones **Cerrar todo** (pide confirmación) y **Actualizar**.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra un issue en el [repositorio de GitHub](https://github.com/prohand/gladys-smartrent/issues).
