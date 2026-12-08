variable "name" {
  description = "Prefixo dos recursos."
  type        = string
  default     = "prontuario"
}

variable "region" {
  description = "Região AWS (São Paulo: dados ficam no Brasil)."
  type        = string
  default     = "sa-east-1"
}

variable "github_repository" {
  description = "Repositório (dono/nome) autorizado a publicar via GitHub Actions."
  type        = string
  default     = "schloenbach/prontuario-app"
}

variable "github_repository_ids" {
  description = "O mesmo repositório no formato com IDs imutáveis (dono@id/repo@id), usado pelo GitHub no token OIDC."
  type        = string
  default     = "schloenbach@315928522/prontuario-app@1488632633"
}

variable "instance_type" {
  description = "Tipo da instância (Graviton/arm64)."
  type        = string
  default     = "t4g.micro"
}

variable "root_volume_gb" {
  description = "Disco do sistema (Docker, imagens, swap)."
  type        = number
  default     = 12
}

variable "data_volume_gb" {
  description = "Disco separado para o Postgres (sobrevive à troca da instância)."
  type        = number
  default     = 8
}

variable "site_domain" {
  description = "Domínio próprio (ex.: app.exemplo.com.br). Vazio = endereço provisório <ip>.sslip.io."
  type        = string
  default     = ""
}

variable "param_prefix" {
  description = "Prefixo dos segredos no SSM Parameter Store (criados pelo bootstrap)."
  type        = string
  default     = "/prontuario"
}

variable "backup_retention_days" {
  description = "Dias que cada backup diário fica guardado no S3."
  type        = number
  default     = 35
}

variable "compose_version" {
  description = "Versão do plugin Docker Compose instalado no servidor."
  type        = string
  default     = "v5.8.1"
}

variable "compose_sha256_aarch64" {
  description = "SHA-256 do binário docker-compose-linux-aarch64 dessa versão."
  type        = string
  default     = "e169103deb35aa6633a78eca0a2a0658275d573dd689a33c839c71badfa00cce"
}
