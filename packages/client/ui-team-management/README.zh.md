# @deepseek-ai/dsh-client-ui-team-management

[English](README.md) | 中文

在 Harness 主面板中嵌入知识库平台的团队管理工作台，并在侧边栏的“知识库”下方注册“团队管理”。

Host 为当前 DeepSeek 账号创建短时、一次性的启动 URL。iframe 将 URL 兑换为 HttpOnly 的知识库平台会话，账号 Token 和知识库凭据不会进入浏览器参数。

团队工作台只占 Harness 主面板内容区。业务页发出 ready 消息后才结束加载；Harness 同时同步当前明暗模式、语义色、字体族、字号和行高。团队切换请求只接受当前 frame 与 launch origin，Harness 校验目标 active 成员关系后重新签发一次性启动票据并重挂载 iframe；重试同样会重新申请票据。

## 模型体验

本包不提交提示词、模型可见上下文、Token 成本或 KV Cache。

## 已知限制

- 业务页面仍由知识库平台的 iframe 承载；Harness 负责账号身份、启动票据、ready/超时状态和主题桥接。
