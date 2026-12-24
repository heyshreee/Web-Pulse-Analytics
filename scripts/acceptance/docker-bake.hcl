group "default" {
  targets = ["tracker", "server", "frontend"]
}

# The server copies from the tracker builder. Its mode=max export covers both
# stages, so only one target writes this cache.
target "tracker" {
  dockerfile = "packages/server/Dockerfile"
  target = "builder"
  tags = ["wp-accept-tracker"]
  cache-from = ["type=gha,scope=wp-accept-server"]
}

target "server" {
  dockerfile = "packages/server/Dockerfile"
  tags = ["wp-accept-server"]
  cache-from = ["type=gha,scope=wp-accept-server"]
  cache-to = ["type=gha,scope=wp-accept-server,mode=max,ignore-error=true"]
}

target "frontend" {
  dockerfile = "docker/frontend.Dockerfile"
  tags = ["wp-accept-frontend"]
  cache-from = ["type=gha,scope=wp-accept-frontend"]
  cache-to = ["type=gha,scope=wp-accept-frontend,mode=max,ignore-error=true"]
}
