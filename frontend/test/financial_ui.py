from playwright.sync_api import sync_playwright, expect
import uuid,datetime,os,shutil,tempfile
from pathlib import Path
from zoneinfo import ZoneInfo
assert os.environ.get('FINTRACK_LOCAL_TEST')=='yes','Requires local test API and isolated database'
output=Path(os.environ.get('TEST_OUTPUT') or tempfile.mkdtemp())
today=datetime.datetime.now(ZoneInfo('America/Argentina/Buenos_Aires')).date().isoformat()
errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=shutil.which('chromium'))
 c=b.new_context(base_url='http://127.0.0.1:'+str(int(os.environ.get('FINTRACK_PORT',5173))),locale='es-AR',timezone_id='America/Argentina/Buenos_Aires')
 r=c.request.post('/api/auth/register',data=dict(email=str(uuid.uuid4())+'@test.invalid',name='Pruebas',password=str(uuid.uuid4())))
 assert r.ok,r.status
 headers={'X-CSRF-Token':r.json()['csrfToken']}
 def post(path,data):
  r=c.request.post('/api/'+path,data=data,headers=headers)
  assert r.ok,(r.status,r.text()[:100])
  return r.json()
 a=post('accounts',dict(name='Banco',initialBalance=3000))
 cats=c.request.get('/api/categories').json()
 for i,(kind,value) in enumerate([('INCOME',1550),('EXPENSE',150),('INCOME',60)]):
  post('transactions',dict(accountId=a['id'],amount=value,type=kind,date=today,categoryId=next(k['id'] for k in cats if k['type']==kind),isReimbursement=i==2))
 page=c.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('response',lambda r:errors.append((r.url[:100],r.status)) if r.status>=400 else None)
 page.on('download',lambda d:d.save_as(output/d.suggested_filename))
 page.set_default_timeout(18000)
 for w in [390,1366]:
  page.set_viewport_size(dict(width=w,height=880))
  page.add_init_script("localStorage.setItem('ft-theme','%s')"%('light' if w==390 else 'dark'))
  for route in ['/','/analysis','/transactions','/planning','/calculator']:
   page.goto(route)
   page.locator('h1').first.wait_for()
   page.wait_for_load_state('networkidle')
   assert page.evaluate('document.documentElement.scrollWidth')<=w, (w,route)
   print(w,route,page.locator('h1').all_inner_texts(),page.evaluate('document.documentElement.scrollWidth'),page.get_by_role('alert').all_inner_texts(),flush=True)
   if route=='/':
    if w==390:
     page.get_by_text('Cuotas pendientes →').wait_for()
     page.screenshot(path=output/'simple.png')
     page.get_by_role('button',name='Personalizar').click()
     page.get_by_label('Modo avanzado').check()
     page.keyboard.press('Escape')
    page.get_by_text('Salud financiera',exact=True).wait_for()
    assert '1.460,00' in page.locator('body').inner_text()
    page.screenshot(path=output/f'dashboard{w}.png')
    if w>500:
     for label in ['CSV','PDF']:
      page.get_by_role('button',name=label,exact=True).first.click()
      page.wait_for_timeout(800)
     print(page.get_by_role('alert').all_inner_texts())
   if route in ['/', '/analysis']:
    group = page.locator('.period-switch')
    for label in ['Año', 'Rango', 'Mes']:
     button = group.get_by_role('button', name=label, exact=True)
     button.click()
     page.wait_for_load_state('networkidle')
     expect(button).to_have_attribute('aria-pressed', 'true')
     assert page.evaluate('document.documentElement.scrollWidth') <= w
   if route=='/planning':
    page.get_by_role('button',name='Metas',exact=True).click()
    goals = page.locator('section').filter(has=page.get_by_role('heading',name='Metas de ahorro',exact=True)).last
    if w==390:
     for currency, target, saved in [('ARS','120000','30000'),('USD','200','50')]:
      goals.get_by_label('Moneda de la meta').select_option(currency)
      goals.get_by_label('Nombre').fill('Fondo '+currency)
      goals.get_by_label('Objetivo en '+currency).fill(target)
      goals.get_by_label('Ahorrado en '+currency).fill(saved)
      goals.get_by_label('Fecha objetivo').fill('2030-12-31')
      goals.get_by_role('button',name='Crear meta').click()
      goals.get_by_role('heading',name='Fondo '+currency).wait_for()
     assert 'Guardá una cotización' in goals.inner_text()
     rate_form = page.locator('form').filter(has_text='Guardar cotización')
     rate_form.get_by_label('ARS por USD').fill('1200')
     rate_form.get_by_role('button',name='Guardar cotización').click()
    goals.get_by_text('≈ USD',exact=True).wait_for()
    for currency,expected in [('ARS',['30.000,00','120.000,00','25,00','100,00']),('USD',['50,00','200,00','60.000,00','240.000,00'])]:
     card = goals.locator('article').filter(has_text='Fondo '+currency)
     assert all(v in card.inner_text() for v in expected),card.inner_text()
     assert card.locator('progress').get_attribute('value')=='25'
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.get_by_role('button',name='Simulador',exact=True).click()
    page.wait_for_timeout(300)
    assert page.evaluate('document.documentElement.scrollWidth')<=w
    page.get_by_label('Nombre de la meta').fill('Viaje')
    page.get_by_label('Mes base (cerrado)').fill('2030-01')
    page.get_by_label('Fecha objetivo',exact=True).first.fill('2030-03-31')
    page.get_by_label('Importe objetivo').fill('100')
    page.get_by_label('Capital inicial').fill('50')
    page.get_by_role('button',name='Comparar',exact=True).click()
    page.get_by_text('Variación mensual del dólar',exact=False).wait_for()
    assert page.evaluate('document.documentElement.scrollWidth')<=w
   if route=='/transactions':
    page.get_by_text('Calidad de datos y calendario de cuotas').click()
    page.wait_for_timeout(300)
    page.get_by_text('advertencias pendientes').wait_for()
    assert page.evaluate('document.documentElement.scrollWidth')<=w
 card = post('accounts',dict(name='Tarjeta de prueba',accountType='CREDIT'))
 page.goto('/transactions')
 page.get_by_role('button',name='Nueva transacción',exact=True).click()
 page.get_by_role('button',name='↑ Ingreso',exact=True).click()
 page.locator('input[placeholder="0.00"]').first.fill('75')
 category = next(k['id'] for k in cats if k['type']=='INCOME')
 page.locator(f'select:has(option[value="{category}"])').last.select_option(category)
 page.locator('select:has(option[value="personal::'+card['id']+'"])').last.select_option('personal::'+card['id'])
 page.get_by_text('El ingreso reduce la deuda',exact=False).wait_for()
 with page.expect_response(lambda r:r.url.endswith('/api/transactions') and r.request.method=='POST') as saved:
  page.get_by_role('button',name='Crear',exact=True).click()
 assert saved.value.status==201, saved.value.text()[:150]
 tx=saved.value.json()
 assert tx['accountId']==card['id'] and tx['type']=='INCOME' and not tx['isReimbursement']
 page.once('dialog',lambda dialog:dialog.accept())
 with page.expect_response(lambda r:r.request.method=='DELETE' and tx['id'] in r.url) as removed:
  page.get_by_role('button',name='Deshacer',exact=True).click()
 assert removed.value.ok
 page.goto('/')
 def button(label):
  return page.get_by_role('button',name=label,exact=True).first
 button('Ocultar importes').click()
 page.locator('.wealth-amount.money-hidden').wait_for()
 button('Mostrar importes').click()
 button('Avisos').click()
 page.get_by_text('Sin indicios de movimientos duplicados.').wait_for()
 page.keyboard.press('Escape')
 button('Buscar').click()
 page.get_by_role('searchbox').fill('Banco')
 button('Banco').click()
 page.get_by_role('dialog').get_by_text('Banco',exact=True).first.wait_for()
 page.keyboard.press('Escape')
 button('Acciones rápidas').click()
 button('Pagar tarjeta').click()
 button('Tarjeta de prueba').click()
 page.get_by_text('Pagar — Tarjeta de prueba').wait_for()
 page.keyboard.press('Escape')
 page.goto('/planning?tab=goals')
 goals=page.locator('section').filter(has=page.get_by_role('heading',name='Metas de ahorro',exact=True)).last
 goals.get_by_label('Origen del ahorro').select_option(a['id'])
 goals.get_by_label('Nombre').fill('Disponible')
 goals.get_by_label('Objetivo en ARS').fill('5000')
 goals.get_by_label('Fecha objetivo').fill('2030-12-31')
 button('Crear meta').click()
 linked=goals.locator('article').filter(has_text='Disponible')
 linked.get_by_text('4.460,00',exact=False).first.wait_for()
 linked.get_by_role('button',name='Simular meta').click()
 expect(page.get_by_label('Capital inicial')).to_have_value('4460')
 page.goto('/transactions')
 page.locator('details[name=transaction-ledger-actions]:has-text("Guardar favorito") summary:visible').first.click()
 button('Guardar favorito').click()
 page.get_by_text('Favoritos de este dispositivo').wait_for()
 page.locator('[role=dialog] .daily-line button').first.click()
 expect(page.locator('input[placeholder="0.00"]').first).not_to_have_value('')
 page.keyboard.press('Escape')
 button('Acciones rápidas').click()
 button('Gasto').click()
 if os.environ.get('TEST_RECEIPT'):
  page.locator('input[type=file]').last.set_input_files(os.environ['TEST_RECEIPT'])
  button('Usar datos').click(timeout=45000)
  expect(page.locator('input[placeholder="0.00"]').first).to_have_value('1234.56')
 page.keyboard.press('Escape')
 b.close()
 assert not errors,errors
 for mask in ['*movimientos*.csv','*resumen*.csv','*.pdf']:
  assert any(output.glob(mask)),mask

# Cross-check the downloaded files against the rendered dashboard fixture.
import csv, subprocess
from decimal import Decimal

def rows(mask):
    with next(output.glob(mask)).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=";"))

detail = rows("*movimientos*.csv")
assert len(detail) == len({r["ID"] for r in detail}) == 3
balance = sum(Decimal(r["Monto"]) * (-1 if r["Tipo"] == "Gasto" else 1) for r in detail)
summary = {(r["Indicador"], r["Moneda"]): r["Valor"] for r in rows("*resumen*.csv")}
assert balance == Decimal(summary["Balance", "ARS"]) == 1460
assert Decimal(summary["Gastos netos", "ARS"]) == 90
assert summary["Tasa de ahorro (%)", "ARS"] == "94.19"
assert summary["Tasa de ahorro (%)", "USD"] == "No calculable"
pdf = subprocess.check_output(["pdftotext", "-layout", next(output.glob("*.pdf")), "-"], text=True)
for value in ("1.460,00", "94.19%", "No calculable"):
    assert value in pdf, value
