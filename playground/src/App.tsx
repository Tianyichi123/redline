import { useRef, useState } from 'react'
import { Artwork, Orbit } from './Artwork.js'

const plans = [
  {
    name: 'Starter', price: 0, yearly: 0, action: '免费使用',
    description: '适合独立探索的个人创作者',
    label: '基础创作工具',
    features: ['3 个创作项目', '5 GB 云端存储', '7 天版本历史', '公开链接分享'],
  },
  {
    name: 'Pro', price: 60, yearly: 48, action: '立即开始',
    description: '为高频创作、持续交付作品的专业设计师打造',
    label: '包含 Starter 的全部功能，另有',
    features: ['不限创作项目数量', '100 GB 云端存储', '90 天版本历史', '自定义域名与品牌'],
  },
  {
    name: 'Team', price: 150, yearly: 120, action: '创建团队',
    description: '为需要紧密协作的创意团队设计',
    label: '包含 Pro 的全部功能，另有',
    features: ['多人实时协作', '1 TB 共享云端存储', '永久保留版本历史', '成员权限与审批'],
  },
] as const
type Plan = typeof plans[number]

const questions = [
  ['可以先免费试用吗？', '可以。Starter 无需绑定银行卡就能创建项目，随时可以升级。'],
  ['年付价格如何计算？', '选择年付会按月付价格的八折一次性收取十二个月的费用。展示的价格是折算后的每月费用。'],
  ['升级会影响已有项目吗？', '你的文件、项目链接和现有版本记录都会保留在原来的工作区。'],
]

function Arrow() {
  return <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3 8h10M8 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function PlanCard({ plan, annual, choose }: { plan: Plan, annual: boolean, choose: () => void }) {
  const featured = plan.name === 'Pro'
  return (
    <article className={featured ? 'plan featured' : 'plan'} data-plan={plan.name}>
      <Artwork shape={plan.name} />
      <h2>{plan.name}{featured && <span className="popular">最受欢迎</span>}</h2>
      <div className="price">
        <span className="currency">¥</span>{annual ? plan.yearly : plan.price}
        <span className="unit">/ 月</span>
      </div>
      <p className="description" data-bug={featured ? 'subtitle' : undefined}>{plan.description}</p>
      <button type="button" className="cta" data-bug={featured ? 'cta' : undefined} onClick={choose}>
        {plan.action} <Arrow />
      </button>
      <div className="features">
        <h3>{plan.label}</h3>
        <ul>{plan.features.map((feature) => <li key={feature}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m3.2 8 3.2 3.25 6.6-6.6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          {feature}
        </li>)}</ul>
      </div>
    </article>
  )
}

export function App() {
  const [annual, setAnnual] = useState(false)
  const [selection, setSelection] = useState<Plan>()
  const dialog = useRef<HTMLDialogElement>(null)
  const select = (plan?: Plan) => {
    setSelection(plan)
    dialog.current?.showModal()
  }

  return (
    <>
      <header className="top">
        <div className="nav-wrap">
          <a className="brand" href="#pricing"><img src="/strata.svg" width="31" alt="" />Strata</a>
          <nav aria-label="主导航">
            <a href="#pricing" aria-current="page">定价</a>
            <a href="#plans">方案对比</a>
            <a href="#faq">常见问题</a>
          </nav>
          <button type="button" className="workspace" data-bug="nav" onClick={() => select()}>进入工作区 <Arrow /></button>
        </div>
      </header>
      <main id="pricing">
        <Orbit />
        <section className="intro" aria-labelledby="title">
          <h1 id="title">选择适合你的方案</h1>
          <p>从第一个灵感到团队交付，让创作拥有更多空间。</p>
          <div className="switch" role="group" aria-label="计费周期">
            <button aria-pressed={!annual} onClick={() => setAnnual(false)}>月付</button>
            <button aria-pressed={annual} onClick={() => setAnnual(true)}>年付 <span>省 20%</span></button>
          </div>
        </section>
        <section id="plans" aria-label="方案对比">
          {plans.map((plan) => <PlanCard key={plan.name} plan={plan} annual={annual} choose={() => select(plan)} />)}
        </section>
        <section id="faq">
          <h2>常见问题</h2>
          {questions.map(([title, body]) => (
            <details key={title}><summary>{title}</summary><p>{body}</p></details>
          ))}
        </section>
      </main>
      <footer>© Strata Studio <a href="#pricing">回到顶部 ↑</a></footer>
      <dialog ref={dialog} aria-labelledby="dialog-title">
        <h2 id="dialog-title">{selection ? `已选择 ${selection.name}` : 'Strata 工作区'}</h2>
        {selection && <p>{annual ? `年付 ¥${selection.yearly * 12}` : `月付 ¥${selection.price}`}</p>}
        <p>这是本地演示页面，不会创建账户或产生费用。</p>
        <button className="cta" onClick={() => dialog.current?.close()}>返回定价页</button>
      </dialog>
    </>
  )
}
