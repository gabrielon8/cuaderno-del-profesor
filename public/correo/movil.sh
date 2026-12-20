#!/data/data/com.termux/files/usr/bin/bash
# Correo de EducaMadrid -> Gmail del cuaderno, en un móvil Android con Termux.
# Uso, dentro de Termux:  curl -fsSL https://raw.githubusercontent.com/gabrielon8/cuaderno-del-profesor/main/public/correo/movil.sh | bash
# Copia cada 30 minutos los correos nuevos de EducaMadrid a la etiqueta «EducaMadrid» de la Gmail del cuaderno.
# Los datos se guardan solo en este móvil, en la carpeta privada de Termux (ninguna otra app puede leerla).
# Todo va dentro de main: así bash lee el script entero antes de empezar (con «curl | bash»).
main() {
set -e
D="$HOME/.correo-educamadrid"
verde() { printf '\033[32m%s\033[0m\n' "$1"; }
rojo() { printf '\033[31m%s\033[0m\n' "$1"; }
paso() { printf '\n\033[36m== %s ==\033[0m\n' "$1"; }

paso '1. Programas necesarios (puede tardar unos minutos)'
pkg install -y python </dev/null >/dev/null 2>&1 || { yes | pkg upgrade >/dev/null 2>&1; pkg install -y python </dev/null >/dev/null; }
verde 'Listo.'

paso '2. ¿Llega este móvil al correo de EducaMadrid?'
if timeout 10 bash -c '</dev/tcp/imap.educa.madrid.org/993' 2>/dev/null; then verde 'Sí llega.'; else rojo 'NO llega. Díselo a Claude.'; exit 1; fi

paso '3. Tus datos (se guardan solo en este móvil)'
mkdir -p "$D"; chmod 700 "$D"
exec 3</dev/tty
read -r -u 3 -p 'Usuario de EducaMadrid: ' EMU
read -r -s -u 3 -p 'Contraseña de EducaMadrid (no se ve al escribir): ' EMP; echo
read -r -u 3 -p 'Gmail del cuaderno: ' GU
echo 'Contraseña de aplicación de esa Gmail (16 letras; se crea en myaccount.google.com/apppasswords).'
read -r -s -u 3 -p 'Contraseña de aplicación (no se ve al escribir): ' GP; echo
GP="${GP// /}"
umask 077
{
  printf 'export EM_USUARIO=%q\n' "$EMU"
  printf 'export EM_CONTRASENA=%q\n' "$EMP"
  printf 'export GMAIL_USUARIO=%q\n' "$GU"
  printf 'export GMAIL_CONTRASENA_APP=%q\n' "$GP"
} > "$D/datos"
chmod 600 "$D/datos"

paso '4. Programa'
cat > "$D/copiar_correo.py" <<'FIN_DEL_PROGRAMA'
"""Copia los correos nuevos de EducaMadrid a la Gmail del cuaderno (carpeta «EducaMadrid»).

Lee por IMAP sin marcar nada como leído, y los mete tal cual en Gmail por IMAP (APPEND):
mismo remitente, fecha y adjuntos. No envía correos ni guarda nada en este repositorio.
Evita duplicados mirando el Message-ID en Gmail, así que no necesita guardar estado.

Secretos (Settings › Secrets and variables › Actions):
  EM_USUARIO, EM_CONTRASENA          cuenta de EducaMadrid
  GMAIL_USUARIO, GMAIL_CONTRASENA_APP  Gmail del cuaderno y su contraseña de aplicación
Variables opcionales: EM_SERVIDOR (por defecto imap.educa.madrid.org), DIAS (por defecto 10).
"""
import email, email.policy, imaplib, os, sys, time
from email.utils import parsedate_to_datetime

EM_HOST = os.environ.get('EM_SERVIDOR') or 'imap.educa.madrid.org'
GMAIL_HOST = 'imap.gmail.com'
DESTINO = 'EducaMadrid'
DIAS = int(os.environ.get('DIAS') or 10)  # 10 días: no se pierde nada aunque el PC esté apagado un puente
MAX_BYTES = 20 * 1024 * 1024  # límite prudente por correo


def entrar(host, usuario, clave):
    try:
        m = imaplib.IMAP4_SSL(host, 993, timeout=30)
    except OSError as e:
        sys.exit(f'No llego al servidor {host}:993 ({type(e).__name__}). ' + diagnostico())
    try:
        m.login(usuario, clave)
    except imaplib.IMAP4.error:
        sys.exit(f'{host} no acepta el usuario o la contraseña: revisa los secretos.')
    return m


def diagnostico():
    """Qué servidores se alcanzan desde aquí (solo conexión, sin datos)."""
    import socket
    out = []
    for h, p in [('imap.educa.madrid.org', 993), ('imap.educa.madrid.org', 143), ('smtp.educa.madrid.org', 465),
                 ('www.educa.madrid.org', 443), ('imap.gmail.com', 993)]:
        try:
            socket.create_connection((h, p), timeout=10).close(); out.append(f'{h}:{p} OK')
        except OSError as e:
            out.append(f'{h}:{p} NO ({type(e).__name__})')
    return 'Prueba de conexiones: ' + ' · '.join(out)


def nuevos(em, desde):
    em.select('INBOX', readonly=True)  # solo lectura: no cambia «leído/no leído»
    typ, data = em.uid('SEARCH', None, 'SINCE', desde)
    return data[0].split() if typ == 'OK' and data and data[0] else []


def message_id(raw):
    return email.message_from_bytes(raw, policy=email.policy.default).get('Message-ID', '').strip()


def ya_esta(gm, mid):
    if not mid:
        return False
    typ, data = gm.uid('SEARCH', None, 'HEADER', 'Message-ID', f'"{mid}"')
    return typ == 'OK' and bool(data and data[0])


def fecha_imap(raw):
    try:
        d = parsedate_to_datetime(email.message_from_bytes(raw).get('Date'))
        return imaplib.Time2Internaldate(d.timestamp())
    except Exception:
        return imaplib.Time2Internaldate(time.time())


def main():
    env = os.environ
    falta = [k for k in ('EM_USUARIO', 'EM_CONTRASENA', 'GMAIL_USUARIO', 'GMAIL_CONTRASENA_APP') if not env.get(k)]
    if falta:
        sys.exit(f'Faltan secretos: {", ".join(falta)}')
    d = time.gmtime(time.time() - DIAS * 86400)  # IMAP pide el mes en inglés, sea cual sea el idioma del equipo
    desde = f"{d.tm_mday:02d}-{'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()[d.tm_mon - 1]}-{d.tm_year}"
    em = entrar(EM_HOST, env['EM_USUARIO'], env['EM_CONTRASENA'])
    gm = entrar(GMAIL_HOST, env['GMAIL_USUARIO'], env['GMAIL_CONTRASENA_APP'])
    gm.create(DESTINO)  # si ya existe, devuelve NO y no pasa nada
    gm.select(DESTINO)
    copiados = saltados = 0
    for uid in nuevos(em, desde):
        typ, data = em.uid('FETCH', uid, '(BODY.PEEK[])')
        if typ != 'OK' or not data or not isinstance(data[0], tuple):
            continue
        raw = data[0][1]
        if len(raw) > MAX_BYTES:
            saltados += 1
            continue
        if ya_esta(gm, message_id(raw)):
            continue
        gm.append(DESTINO, None, fecha_imap(raw), raw)
        copiados += 1
    em.logout(); gm.logout()
    # Solo cifras: nunca remitentes, asuntos ni contenido en el registro.
    print(f'Correos nuevos copiados: {copiados}' + (f' · demasiado grandes: {saltados}' if saltados else ''))


if __name__ == '__main__':
    main()
FIN_DEL_PROGRAMA
cat > "$D/una_vez.sh" <<'EOF'
#!/data/data/com.termux/files/usr/bin/bash
D="$HOME/.correo-educamadrid"
. "$D/datos"
out=$(python "$D/copiar_correo.py" 2>&1 | tail -n 3 | tr '\n' ' ')
echo "$(date '+%Y-%m-%d %H:%M')  $out" >> "$D/registro.txt"
tail -n 300 "$D/registro.txt" > "$D/registro.tmp" && mv "$D/registro.tmp" "$D/registro.txt"
EOF
cat > "$D/bucle.sh" <<'EOF'
#!/data/data/com.termux/files/usr/bin/bash
# Una sola copia funcionando a la vez.
D="$HOME/.correo-educamadrid"
if [ -f "$D/pid" ] && kill -0 "$(cat "$D/pid")" 2>/dev/null; then exit 0; fi
echo $$ > "$D/pid"
command -v termux-wake-lock >/dev/null && termux-wake-lock
while true; do bash "$D/una_vez.sh"; sleep 1800; done
EOF
chmod 700 "$D"/*.sh

paso '5. Primera prueba'
bash "$D/una_vez.sh"
tail -n 1 "$D/registro.txt"
if ! tail -n 1 "$D/registro.txt" | grep -q 'Correos nuevos copiados'; then rojo 'Algo ha fallado (mira el mensaje de arriba). Vuelve a pegar el comando para escribir los datos otra vez, o díselo a Claude.'; exit 1; fi

paso '6. Dejarlo funcionando (y que arranque solo al encender el móvil)'
mkdir -p "$HOME/.termux/boot"
printf '#!/data/data/com.termux/files/usr/bin/bash\nnohup bash %s/bucle.sh >/dev/null 2>&1 &\n' "$D" > "$HOME/.termux/boot/correo-educamadrid"
chmod 700 "$HOME/.termux/boot/correo-educamadrid"
nohup bash "$D/bucle.sh" >/dev/null 2>&1 &
verde 'Listo. Cada 30 minutos el correo nuevo de EducaMadrid llega a la etiqueta «EducaMadrid» de la Gmail del cuaderno.'
echo "Registro (solo cifras): $D/registro.txt  ·  Para quitarlo: bash $D/quitar.sh"
cat > "$D/quitar.sh" <<'EOF'
#!/data/data/com.termux/files/usr/bin/bash
D="$HOME/.correo-educamadrid"
[ -f "$D/pid" ] && kill "$(cat "$D/pid")" 2>/dev/null
command -v termux-wake-unlock >/dev/null && termux-wake-unlock
rm -f "$HOME/.termux/boot/correo-educamadrid"; rm -rf "$D"
echo 'Quitado: ya no se copia el correo y tus datos se han borrado de este móvil.'
EOF
chmod 700 "$D/quitar.sh"
}
main "$@"
