#!/bin/sh
# Avvia lo storage privato delle foto di riferimento (SeaweedFS, compatibile S3).
# Due utenti: il backend scrive, il servizio di verifica può solo leggere.
set -eu
umask 077
BUCKET=foto-riferimento

cat > /tmp/s3.json <<JSON
{"identities": [
  {"name": "backend", "actions": ["Admin", "Read", "Write", "List"],
   "credentials": [{"accessKey": "$BACKEND_KEY", "secretKey": "$BACKEND_SECRET"}]},
  {"name": "verificatore", "actions": ["Read:$BUCKET"],
   "credentials": [{"accessKey": "$LETTURA_KEY", "secretKey": "$LETTURA_SECRET"}]}
]}
JSON

s3() {
  curl -sf -o /dev/null --aws-sigv4 "aws:amz:us-east-1:s3" --user "$BACKEND_KEY:$BACKEND_SECRET" "$@"
}

# crea il bucket e fa cifrare ogni foto sul disco; /tmp/pronto serve all'healthcheck
prepara() {
  rm -f /tmp/pronto
  url="http://127.0.0.1:9000/$BUCKET"
  until s3 -I "$url" || s3 -X PUT "$url"; do sleep 1; done
  regola='<ServerSideEncryptionConfiguration><Rule><ApplyServerSideEncryptionByDefault><SSEAlgorithm>AES256</SSEAlgorithm></ApplyServerSideEncryptionByDefault></Rule></ServerSideEncryptionConfiguration>'
  until s3 -X PUT --data "$regola" "$url?encryption"; do sleep 1; done
  touch /tmp/pronto
}
prepara &

# solo la porta S3 è raggiungibile: le altre non chiedono la password
exec weed server -dir=/data -ip=127.0.0.1 -ip.bind=127.0.0.1 -master.volumeSizeLimitMB=1024 \
  -s3 -s3.port=9000 -s3.ip.bind=0.0.0.0 -s3.config=/tmp/s3.json
