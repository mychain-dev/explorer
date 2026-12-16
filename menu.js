// Resolve only the deployment path. The current query and fragment may identify a private chain.
const manifest = new URL('./nano.json', location.href)
const host = new URL('https://aaronp.github.io/nano/#/p/workspace')
host.searchParams.set('src', manifest.href)
document.querySelector('#open-nano').href = host.href
const menu = document.querySelector('.nano-actions')
const links = menu.querySelector('div')
function align() {
  if (!menu.open) return
  links.style.right = '0px'
  const left = links.getBoundingClientRect().left
  if (left < 8) links.style.right = (left - 8) + 'px'
}
menu.addEventListener('toggle', align)
window.addEventListener('resize', align)
document.addEventListener('click', event => { if (!menu.contains(event.target)) menu.open = false })
menu.addEventListener('keydown', event => {
  if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus() }
})
