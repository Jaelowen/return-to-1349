import subprocess,json,time,pathlib
p=str(pathlib.Path(__file__).resolve().parents[1])+'/'
def ev(code):
 r=subprocess.run(['wechatide','-c','Codex','automation_evaluate','--project',p,'--fn-source','function(){'+code+'}'],capture_output=True,text=True,timeout=40)
 j=json.loads(r.stdout[r.stdout.index('{'):]);assert j.get('ok'),j
 v=j['result']
 while isinstance(v,dict)and'result'in v:v=v['result']
 return v
samples={}
for i in range(10):
 samples['before']=ev('var p=getCurrentPages()[0];return p&&p.preview?p.preview.report():{};')
 if samples['before'].get('ready'):break
 time.sleep(1)
assert samples['before']['ready']
time.sleep(14)
samples['after']=ev('return getCurrentPages()[0].preview.report();')
assert samples['after']['audio']['rain']['time']>samples['before']['audio']['rain']['time']+12
assert samples['after']['audio']['loopStarts']==samples['before']['audio']['loopStarts'] and not samples['after']['audioError']
# Exercise page lifecycle only when there is no user touch.
if samples['after']['input']['left'] is None and samples['after']['input']['right'] is None:
 samples['hidden']=ev('var p=getCurrentPages()[0];p.onHide();return p.preview.report();')
 time.sleep(.4)
 samples['shown']=ev('var p=getCurrentPages()[0];p.onShow();p.onShow();return p.preview.report();')
 time.sleep(1)
 samples['shown']=ev('return getCurrentPages()[0].preview.report();')
 pathlib.Path(p+'validation/rain-buffer-runtime.json').write_text(json.dumps(samples,ensure_ascii=False,indent=2)+'\n')
 assert samples['hidden']['audio']['rain']['state']=='suspended'
 assert samples['shown']['audio']['rain']['state']=='running'
 assert samples['shown']['audio']['loopStarts']==samples['hidden']['audio']['loopStarts']+1
pathlib.Path(p+'validation/rain-buffer-runtime.json').write_text(json.dumps(samples,ensure_ascii=False,indent=2)+'\n')
print('PASS continuous native buffer clock, one source pair, lifecycle')
