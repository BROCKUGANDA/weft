# Deployment notes

## Docker images

Two generic Dockerfiles build every backend image; no service-specific
Dockerfile is required.

| Image | Dockerfile | Build args |
| --- | --- | --- |
| `weft/core-api` | `infrastructure/docker/Dockerfile.node-service` | `SERVICE_PATH=services/core-api`, `SERVICE_PORT=4000` |
| `weft/realtime-gateway` | `infrastructure/docker/Dockerfile.node-service` | `SERVICE_PATH=services/realtime-gateway`, `SERVICE_PORT=4001` |
| `weft/connector-runtime` | `infrastructure/docker/Dockerfile.node-service` | `SERVICE_PATH=services/connector-runtime`, `SERVICE_PORT=4003` |
| `weft/agent-runtime` | `infrastructure/docker/Dockerfile.python-service` | `SERVICE_PATH=services/agent-runtime`, `SERVICE_PORT=8000` |
| `weft/workflow-engine` | `infrastructure/docker/Dockerfile.python-service` | `SERVICE_PATH=services/workflow-engine`, `SERVICE_PORT=4002` |
| `weft/evaluation-service` | `infrastructure/docker/Dockerfile.python-service` | `SERVICE_PATH=services/evaluation-service`, `SERVICE_PORT=4004` |
| `weft/weft-studio` | `infrastructure/docker/Dockerfile.node-service` | `SERVICE_PATH=apps/weft-studio`, `SERVICE_PORT=3000` |

Build from the **repository root** so workspace lockfiles are in the context:

```bash
docker build -f infrastructure/docker/Dockerfile.node-service \
  --build-arg SERVICE_PATH=services/core-api --build-arg SERVICE_PORT=4000 \
  -t weft/core-api:dev .
```

Both images are multi-stage, install production dependencies with
`npm ci --omit=dev` (Node) or an isolated venv (Python), run as uid 10001, and
include a liveness healthcheck. The container entrypoint is overridable through
`WEFT_START_COMMAND`; the defaults assume NestJS `dist/main.js` for Node and
`uvicorn agent_runtime.main:app` for Python. Compose overrides the command for
the Temporal worker, evaluation service and Next.js studio, which are not
NestJS/FastAPI entrypoints.

## Kubernetes

`kubernetes/` contains plain YAML manifests: namespace, ConfigMap, Secret
**template**, three Deployments (api, runtime, gateway), Services, Ingress and
HPAs. Apply in order:

```bash
kubectl apply -f infrastructure/deployment/kubernetes/namespace.yaml
kubectl apply -f infrastructure/deployment/kubernetes/configmap.yaml
# Create/render the Secret from the external manager BEFORE deploying pods.
kubectl apply -f infrastructure/deployment/kubernetes/secret-template.yaml
kubectl apply -f infrastructure/deployment/kubernetes/deployments.yaml
kubectl apply -f infrastructure/deployment/kubernetes/services.yaml
kubectl apply -f infrastructure/deployment/kubernetes/ingress.yaml
kubectl apply -f infrastructure/deployment/kubernetes/hpa.yaml
```

The committed `secret-template.yaml` contains placeholders only. In production
replace it with an ExternalSecret rendered by the External Secrets Operator.
Image tags in the manifests are fixed development placeholders; a release
pipeline must substitute the git tag before applying (see `.github/workflows/release.yml`).

## Verification status

No container image was built and no Kubernetes cluster was contacted here:
Docker is not installed on the DevOps machine. All manifests are written as
standard YAML and are syntax-checked by `make verify` where a YAML parser is
available.
