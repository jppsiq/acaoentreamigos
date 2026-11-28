import asyncio, re, sys, os
from playwright.async_api import async_playwright

BASE = 'http://127.0.0.1:8765'
SHOTS = '/home/claude/rifa/work/shots'
os.makedirs(SHOTS, exist_ok=True)
falhas = []
def ok(cond, msg):
    print(('OK   ' if cond else 'FALHA ') + msg)
    if not cond: falhas.append(msg)

INIT = """
window.__abertos = [];
window.open = (u) => { window.__abertos.push(u); return null; };
"""

async def entrar(page, who):
    await page.goto(f'{BASE}/painel/?as={who}')
    await page.click('#btnEntrar')

async def ficha(page, n):
    await page.click(f'#grade .pt[data-n="{n}"]')
    await page.wait_for_selector('#folha:not(.oculto)')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
        await ctx.add_init_script(INIT)
        erros = []
        joao = await ctx.new_page(); joao.on('pageerror', lambda e: erros.append(str(e)))
        await joao.goto(BASE + '/painel/'); await joao.evaluate('localStorage.clear(); sessionStorage.clear()')

        # 1. Primeiro acesso: responsável cria o próprio login e inicia a rifa
        await joao.goto(BASE + '/painel/')
        await joao.wait_for_selector('#telaPrimeiro:not(.oculto)')
        await joao.screenshot(path=f'{SHOTS}/01-primeiro-acesso.png')
        await joao.fill('#pmNome', 'João Pedro'); await joao.fill('#pmUsuario', 'joao')
        await joao.fill('#pmSenha', 'senha123'); await joao.fill('#pmSenha2', 'senha124')
        await joao.click('#btnPrimeiro')
        ok('não são iguais' in await joao.inner_text('#pmErro'), 'primeiro acesso confere as duas senhas')
        await joao.fill('#pmSenha2', 'senha123'); await joao.click('#btnPrimeiro')
        await joao.wait_for_selector('#btnIniciar:visible')
        await joao.click('#btnIniciar')
        await joao.wait_for_selector('#grade .pt[data-n="350"]')
        ok(await joao.locator('#grade .pt').count() == 350, 'rifa iniciada com 350 pontos')
        ok((await joao.inner_text('#quem')) == 'João Pedro', 'nome do responsável no topo')

        # 2. Responsável cria logins das organizadoras
        await joao.click('#nav [data-aba="ajustes"]')
        async def criar(nome, usuario, senha):
            await joao.fill('#nlNome', nome); await joao.fill('#nlUsuario', usuario); await joao.fill('#nlSenha', senha)
            await joao.click('#btnNovoLogin')
        await criar('Ana Teste', 'ana', 'ana12345')
        await joao.wait_for_selector('#listaAdmins >> text=Ana Teste')
        await criar('Bia Teste', 'bia', 'bia12345')
        await joao.wait_for_selector('#listaAdmins >> text=Bia Teste')
        await criar('Outra', 'ana', 'xyz12345')
        await joao.wait_for_function("document.getElementById('nlErro').textContent.includes('já existe')")
        ok(True, 'não deixa criar usuário repetido')
        ok((await joao.inner_text('#quem')) == 'João Pedro', 'criar login não desloga o responsável')
        await joao.fill('#nlNome', ''); await joao.fill('#nlUsuario', ''); await joao.fill('#nlSenha', '')
        await joao.screenshot(path=f'{SHOTS}/02-logins.png', full_page=True)

        ana = await ctx.new_page(); ana.on('pageerror', lambda e: erros.append(str(e)))
        await ana.goto(BASE + '/painel/')
        await ana.wait_for_selector('#telaLogin:not(.oculto)')
        await ana.fill('#lgUsuario', 'Ana'); await ana.fill('#lgSenha', 'errada1')
        await ana.click('#btnEntrar')
        await ana.wait_for_function("document.getElementById('lgErro').textContent.includes('incorretos')")
        ok(True, 'senha errada não entra')
        await ana.screenshot(path=f'{SHOTS}/02b-login.png')
        await ana.fill('#lgSenha', 'ana12345'); await ana.click('#btnEntrar')
        await ana.wait_for_selector('#grade .pt[data-n="1"]', timeout=8000)
        ok(True, 'organizadora entra com usuário e senha (maiúscula no usuário aceita)')
        # troca de senha
        await ana.click('#nav [data-aba="ajustes"]')
        await ana.fill('#msAtual', 'ana12345'); await ana.fill('#msNova', 'nova1234'); await ana.fill('#msNova2', 'nova1234')
        await ana.click('#btnSenha')
        await ana.wait_for_selector('.toast:has-text("Senha trocada")')
        ok(True, 'organizadora troca a própria senha')
        await ana.click('#nav [data-aba="pontos"]')

        # Bia entra e depois é removida pelo responsável
        bia = await ctx.new_page(); bia.on('pageerror', lambda e: erros.append(str(e)))
        await bia.goto(BASE + '/painel/')
        await bia.fill('#lgUsuario', 'bia'); await bia.fill('#lgSenha', 'bia12345'); await bia.click('#btnEntrar')
        await bia.wait_for_selector('#grade .pt[data-n="1"]', timeout=8000)
        await joao.click('#listaAdmins .adm:has-text("Bia Teste") >> text=Remover')
        await joao.click('#cfSim')
        await bia.wait_for_selector('#telaSemAcesso:not(.oculto)', timeout=8000)
        ok(await bia.locator('#app').is_hidden(), 'login removido perde o acesso na hora')
        await joao.click('#nav [data-aba="pontos"]')

        # 3. Reserva simples (Ana) e validação de nome obrigatório
        await ficha(ana, 12)
        await ana.click('#folha .segmento button:has-text("Reservado")')
        await ana.click('#fSalvar')
        ok('Informe o nome' in await ana.inner_text('#fNomeErro'), 'nome obrigatório para reservar')
        await ana.fill('#fNome', 'Maria das Graças')
        await ana.fill('#fTel', '(85) 98888-7777')
        await ana.screenshot(path=f'{SHOTS}/03-ficha-reserva.png')
        await ana.click('#fWhats')
        abertos = await ana.evaluate('window.__abertos')
        ok(len(abertos) == 1 and abertos[0].startswith('https://wa.me/5585988887777?text='), 'botão WhatsApp com número normalizado')
        txt = await ana.evaluate('decodeURIComponent(window.__abertos[0].split("text=")[1])')
        print('   msg:', txt.replace('\n', ' | '))
        ok('012' in txt and 'R$' in txt and '10902689000101' in txt, 'mensagem com número, valor e PIX')
        await ana.click('#fSalvar')
        await joao.wait_for_function('document.querySelector(\'#grade .pt[data-n="12"]\').classList.contains("R")', timeout=5000)
        ok(True, 'reserva da Ana aparece em tempo real para o João')

        # 4. Venda direta (João) com dinheiro
        await ficha(joao, 45)
        await joao.click('#folha .segmento button:has-text("Vendido")')
        await joao.fill('#fNome', 'Maria das Graças')
        await joao.fill('#fTel', '85988887777')
        await joao.click('#fPag button[data-v="dinheiro"]')
        await joao.screenshot(path=f'{SHOTS}/04-ficha-venda.png')
        await joao.click('#fSalvar')
        await ana.wait_for_function('document.querySelector(\'#grade .pt[data-n="45"]\').classList.contains("V")', timeout=5000)

        # 5. Lote: Ana seleciona 100, 101, 210 e reserva para Carlos
        await ana.click('#btnSelecionar')
        for n in (100, 101, 210): await ana.click(f'#grade .pt[data-n="{n}"]')
        await ana.click(f'#grade .pt[data-n="45"]')  # vendido: não seleciona
        ok('3 selecionados' in await ana.inner_text('#selInfo'), 'seleção múltipla ignora vendidos')
        await ana.screenshot(path=f'{SHOTS}/05-selecao.png')
        await ana.click('#selReservar')
        await ana.fill('#fNome', 'Carlos Henrique')
        await ana.fill('#fTel', '85 99999-1111')
        await ana.click('#fSalvar')
        await joao.wait_for_function('["100","101","210"].every(n=>document.querySelector(`#grade .pt[data-n="${n}"]`).classList.contains("R"))', timeout=5000)
        ok(True, 'reserva em lote de 3 números')

        # 6. Conflito: os dois abrem o 200; Ana salva; João vê aviso e não sobrescreve
        await ficha(joao, 200); await ficha(ana, 200)
        await ana.click('#folha .segmento button:has-text("Reservado")'); await ana.fill('#fNome', 'Pedro da Ana')
        await joao.click('#folha .segmento button:has-text("Vendido")'); await joao.fill('#fNome', 'José do João')
        await ana.click('#fSalvar')
        await joao.wait_for_selector('#fConflito .conflito', timeout=5000)
        ok(True, 'aviso ao vivo: ponto alterado pela outra pessoa')
        await joao.screenshot(path=f'{SHOTS}/06-conflito.png')
        await joao.click('#fSalvar')
        await joao.wait_for_timeout(800)
        st = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)["points/0200"]')
        ok(st['buyer'] == 'Pedro da Ana' and st['status'] == 'R', 'salvar com conflito NÃO sobrescreveu a Ana')
        await joao.click('text=Recarregar com os dados atuais')
        v = await joao.input_value('#fNome'); print('   valor após recarregar:', repr(v), await joao.evaluate('document.querySelectorAll("#fNome").length'))
        ok(v == 'Pedro da Ana', 'recarregar mostra os dados atuais')
        await joao.click('#folha .fechar')

        # 7. Corrida: os dois salvam o 201 ao mesmo tempo
        await ficha(joao, 201); await ficha(ana, 201)
        await joao.click('#folha .segmento button:has-text("Vendido")'); await joao.fill('#fNome', 'Corrida João')
        await ana.click('#folha .segmento button:has-text("Reservado")'); await ana.fill('#fNome', 'Corrida Ana')
        await asyncio.gather(joao.click('#fSalvar'), ana.click('#fSalvar'))
        await joao.wait_for_timeout(1500)
        d = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)')
        p201 = d['points/0201']
        logs201 = [v for k2, v in d.items() if k2.startswith('log/') and v.get('num') == 201]
        conf = (await joao.locator('#fConflito .conflito').count()) + (await ana.locator('#fConflito .conflito').count())
        print('   201 ->', p201['status'], p201['buyer'], '| logs', len(logs201), '| avisos', conf)
        ok(len(logs201) == 1 and p201['v'] == 1 and conf == 1, 'salvamento simultâneo: só um grava, o outro recebe aviso')
        for pg in (joao, ana):
            if await pg.locator('#folha:not(.oculto)').count(): await pg.click('#folha .fechar')

        # 8. Confirmar pagamento pela lista de compradores (Carlos) e desfazer venda com confirmação
        await ana.click('#nav [data-aba="compradores"]')
        await ana.wait_for_selector('.comp:has-text("Carlos Henrique")')
        await ana.screenshot(path=f'{SHOTS}/07-compradores.png', full_page=True)
        await ana.click('.comp:has-text("Carlos Henrique") >> text=Confirmar pagamento')
        await ana.click('#fSalvar')
        await ana.wait_for_selector('.comp:has-text("Carlos Henrique") >> text=3 pagos')
        ok(True, 'confirmar pagamento em lote pela lista de compradores')
        maria = await ana.inner_text('.comp:has-text("Maria das Graças")')
        ok('012' in maria and '045' in maria, 'compradores agrupados por nome (012 e 045 da Maria)')
        await ana.click('#nav [data-aba="pontos"]')
        await ficha(ana, 45)
        await ana.click('#folha .segmento button:has-text("Disponível")')
        ok((await ana.inner_text('#fSalvar')) == 'Desfazer venda', 'botão muda para Desfazer venda')
        await ana.click('#fSalvar')
        await ana.wait_for_selector('text=Isso desfaz uma venda')
        await ana.screenshot(path=f'{SHOTS}/08-desfazer.png')
        await ana.click('#cfNao')
        await ana.click('#folha .fechar')
        ok(await ana.evaluate('JSON.parse(localStorage.fakedb_v1)["points/0045"].status') == 'V', 'cancelar a confirmação mantém a venda')

        # 9. Reserva antiga (simula reserva de 5 dias atrás)
        await ana.evaluate("""() => { const d = JSON.parse(localStorage.fakedb_v1); d['points/0012'].reservedAt = Date.now() - 5*86400000; localStorage.fakedb_v1 = JSON.stringify(d); window.dispatchEvent(new StorageEvent('storage', {key:'fakedb_v1'})); }""")
        await ana.reload(); await ana.wait_for_selector('#grade .pt[data-n="12"]')
        await ana.wait_for_timeout(600)
        ok(await ana.locator('#grade .pt[data-n="12"].antigo').count() == 1, 'reserva com mais de 3 dias destacada')
        await ana.click('#filtros [data-f="antigo"]')
        ok(await ana.locator('#grade .pt').count() == 1, 'filtro reservas antigas')
        await ana.click('#filtros [data-f="todos"]')
        await ana.fill('#busca', 'carlos')
        ok(await ana.locator('#grade .pt').count() == 3, 'busca por nome do comprador')
        await ana.fill('#busca', '210')
        ok(await ana.locator('#grade .pt').count() == 1, 'busca por número')
        await ana.fill('#busca', '')
        await ana.screenshot(path=f'{SHOTS}/09-painel.png', full_page=False)

        # 10. Ajustes: aumentar para 400, tentar reduzir abaixo do ocupado
        await joao.click('#nav [data-aba="ajustes"]')
        await joao.fill('#inTotal', '400'); await joao.click('#salvarTotal')
        await joao.wait_for_function('JSON.parse(localStorage.fakedb_v1)["public/state"].total === 400')
        st = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)["public/state"]')
        ok(st['grid'][11] == 'R' and len(st['grid']) == 400, 'aumentar para 400 mantém os dados')
        await joao.fill('#inTotal', '200'); await joao.click('#salvarTotal')
        await joao.wait_for_selector('.toast.erro')
        ok('Não dá para reduzir' in await joao.inner_text('.toast.erro'), 'bloqueia reduzir abaixo de ponto ocupado')
        await joao.fill('#inTotal', '380'); await joao.click('#salvarTotal')
        await joao.wait_for_function('JSON.parse(localStorage.fakedb_v1)["public/state"].total === 380')
        ok(True, 'reduzir para 380 (sem ocupados acima) funciona')
        await joao.fill('#inData', '2026-12-20'); await joao.click('#salvarData')
        await joao.screenshot(path=f'{SHOTS}/10-ajustes.png', full_page=True)

        # 11. Backup CSV
        async with joao.expect_download() as dl:
            await joao.click('#csvPontos')
        f = await (await dl.value).path()
        conteudo = open(f, encoding='utf-8-sig').read()
        ok('Carlos Henrique' in conteudo and conteudo.count('\n') >= 380, 'CSV com todos os pontos e dados')
        print('   CSV:', conteudo.splitlines()[0][:120])
        async with joao.expect_download() as dl2:
            await joao.click('#csvLog')
        ok('Disponível' in open(await (await dl2.value).path(), encoding='utf-8-sig').read(), 'CSV do histórico')

        # 12. Histórico
        await joao.click('#nav [data-aba="historico"]')
        await joao.wait_for_selector('.log')
        h = await joao.inner_text('#listaLog')
        ok('Ana Teste' in h and 'Disponível → Reservado' in h and 'Login criado' in h, 'histórico com quem, número e status')
        await joao.screenshot(path=f'{SHOTS}/11-historico.png')

        # 13. Página pública: só status, sem dados pessoais
        pub = await ctx.new_page(); pub.on('pageerror', lambda e: erros.append(str(e)))
        await pub.goto(BASE + '/')
        await pub.wait_for_selector('#grade .pt')
        await pub.wait_for_timeout(500)
        html = await pub.content()
        ok(not any(x in html for x in ['Maria', 'Carlos', 'Pedro', '9888', 'Ana Teste']), 'página pública sem nomes ou telefones')
        ok(await pub.locator('#grade .pt').count() == 380, 'página pública com 380 números')
        ok('painel' not in html.lower(), 'página pública sem link para o painel')
        cV = await pub.inner_text('#cV'); cR = await pub.inner_text('#cR')
        print('   contadores públicos: vendidos', cV, 'reservados', cR)
        await pub.screenshot(path=f'{SHOTS}/12-publica.png', full_page=True)
        # atualização em tempo real
        await ficha(ana, 300)
        await ana.click('#folha .segmento button:has-text("Vendido")'); await ana.fill('#fNome', 'Tempo Real'); await ana.click('#fSalvar')
        await pub.wait_for_function('document.querySelector(\'#grade .pt:nth-child(300)\').classList.contains("V")', timeout=5000)
        ok(True, 'página pública atualiza sozinha')

        # 14. Modo teste não grava
        await joao.click('#nav [data-aba="sorteio"]')
        await joao.click('text=Testar sorteio do 1º prêmio')
        await joao.wait_for_selector('#sorteioTela .num.final', timeout=8000)
        await joao.screenshot(path=f'{SHOTS}/13-teste.png')
        await joao.click('#sorteioTela >> text=Fechar')
        await joao.click('text=Testar sorteio do 2º prêmio')
        await joao.wait_for_selector('#sorteioTela .num.final', timeout=8000)
        await joao.click('#sorteioTela >> text=Fechar')
        d = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)')
        ok(d['public/state']['results'] == {'first': None, 'second': None} and not any(k2.startswith('draws/') for k2 in d), 'modo teste não grava resultado')

        # 15. Encerrar vendas, bloqueio de alterações, sorteio real
        # libera reservas pendentes? deixamos 012 e 200 reservados para conferir que ficam fora
        await joao.click('button:has-text("Encerrar vendas")')
        await joao.click('#cfSim')
        await joao.wait_for_selector('text=Vendas encerradas em')
        d = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)')
        grid = d['public/state']['grid']
        cands = [i+1 for i, c in enumerate(grid) if c == 'V']
        print('   concorrentes:', cands)
        ok(12 not in cands and 200 not in cands, 'reservados ficam fora do sorteio')
        await ana.click('#nav [data-aba="pontos"]')
        await ana.wait_for_selector('#avisoFechado:not(.oculto)')
        await ficha(ana, 50)
        ok(await ana.locator('#fSalvar').count() == 0, 'após encerrar, ficha sem botão salvar')
        await ana.click('#folha .fechar')
        await joao.screenshot(path=f'{SHOTS}/14-encerrado.png', full_page=True)
        await joao.click('text=Sortear 1º prêmio (drone)')
        await joao.click('#cfSim')
        await joao.wait_for_selector('#sorteioTela:not(.oculto) .num.girando')
        await joao.wait_for_timeout(1500)
        await joao.screenshot(path=f'{SHOTS}/15-girando.png')
        await joao.wait_for_selector('#sorteioTela .num.final', timeout=8000)
        await joao.screenshot(path=f'{SHOTS}/16-ganhador.png')
        g1 = int(await joao.inner_text('#sorteioTela .num'))
        await joao.click('#sorteioTela >> text=Fechar')
        ok(g1 in cands, f'1º ganhador ({g1}) está entre os vendidos')
        ok(await joao.locator('text=Sortear 1º prêmio').count() == 0, 'sem botão para sortear o 1º de novo')
        await joao.click('text=Sortear 2º prêmio (kit de pedras)')
        await joao.click('#cfSim')
        await joao.wait_for_selector('#sorteioTela .num.final', timeout=8000)
        g2 = int(await joao.inner_text('#sorteioTela .num'))
        await joao.click('#sorteioTela >> text=Fechar')
        ok(g2 in cands and g2 != g1, f'2º ganhador ({g2}) diferente do 1º')
        d = await joao.evaluate('JSON.parse(localStorage.fakedb_v1)')
        ok(d['draws/first']['byName'] == 'João Pedro' and d['draws/first']['count'] == len(cands), 'sorteio gravado com quem e quantos concorreram')
        await joao.screenshot(path=f'{SHOTS}/17-resultados.png', full_page=True)
        await pub.wait_for_selector('#ganhadores:not(.oculto)', timeout=5000)
        gtxt = await pub.inner_text('#ganLista')
        ok(f'{g1:03d}' in gtxt and f'{g2:03d}' in gtxt, 'ganhadores publicados na página pública')
        await pub.evaluate('window.scrollTo(0,0)')
        await pub.screenshot(path=f'{SHOTS}/18-publica-ganhadores.png')

        # 16. Desktop
        desk = await b.new_context(viewport={'width': 1280, 'height': 900})
        dp = await desk.new_page()
        await dp.goto(BASE + '/'); await dp.evaluate("(d) => localStorage.fakedb_v1 = d", await joao.evaluate('localStorage.fakedb_v1'))
        await dp.reload(); await dp.wait_for_selector('#grade .pt'); await dp.wait_for_timeout(400)
        await dp.screenshot(path=f'{SHOTS}/19-publica-desktop.png', full_page=True)

        ok(not erros, 'nenhum erro de JavaScript' + (': ' + '; '.join(erros) if erros else ''))
        print('\nretentativas de transação simuladas:', await joao.evaluate('window.__fakeRetries || 0'), await ana.evaluate('window.__fakeRetries || 0'))
        await b.close()
    print('\nFALHAS:', len(falhas))
    for f in falhas: print(' -', f)

asyncio.run(main())
